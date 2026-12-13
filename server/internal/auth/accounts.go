/*
本文件提供管理员账号管理，保护最后一个启用的管理员并撤销失效会话。
*/
package auth

import (
	"crypto/rand"
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"github.com/go-sql-driver/mysql"
	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
	"github.com/micro-scaff/company-website-template/server/internal/platform/storage"
	"golang.org/x/crypto/bcrypt"
)

/*
listUsers 读取账号列表及公开给管理员的状态字段。
  - w 为响应写入器。
  - r 为管理员请求。
*/
func (service *Service) listUsers(w http.ResponseWriter, r *http.Request) {
	rows, err := service.db.QueryContext(r.Context(), "SELECT id,login_name,display_name,role,(status='active') FROM admin_users ORDER BY login_name,id")
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	defer rows.Close()
	users := make([]api.Identity, 0)
	for rows.Next() {
		var user api.Identity
		if err := rows.Scan(&user.ID, &user.Login, &user.DisplayName, &user.Role, &user.Enabled); err != nil {
			api.RespondFailure(w, r, err)
			return
		}
		users = append(users, user)
	}
	if err := rows.Err(); err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	api.OK(w, r, http.StatusOK, users)
}

/*
createUser 按后台设置创建账号。
  - w 为响应写入器。
  - r 为已经过管理员及 CSRF 校验的请求。
*/
func (service *Service) createUser(w http.ResponseWriter, r *http.Request) {
	service.saveUser(w, r, "")
}

/*
updateUser 修改账号资料、角色、状态及可选的新口令。
  - w 为响应写入器。
  - r 为已经过管理员及 CSRF 校验的请求。
*/
func (service *Service) updateUser(w http.ResponseWriter, r *http.Request) {
	service.saveUser(w, r, r.PathValue("id"))
}

/*
saveUser 在同一事务更新账号、撤销相关会话并记录审计。
  - w 为响应写入器。
  - r 为管理员请求。
  - id 为待修改账号 ID，空值代表新建。
*/
func (service *Service) saveUser(w http.ResponseWriter, r *http.Request, id string) {
	var input accountInput
	if err := api.Decode(w, r, &input); err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	input.Login = strings.TrimSpace(input.Login)
	input.DisplayName = strings.TrimSpace(input.DisplayName)
	creating := id == ""
	if err := validateAccount(input, creating); err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	var hash []byte
	if input.Password != "" {
		var err error
		hash, err = bcrypt.GenerateFromPassword([]byte(input.Password), bcrypt.DefaultCost)
		if err != nil {
			api.RespondFailure(w, r, err)
			return
		}
	}
	ctx := r.Context()
	tx, err := service.db.BeginTx(ctx, nil)
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	defer tx.Rollback()

	var locked int
	if err := tx.QueryRowContext(ctx, "SELECT id FROM site_runtime WHERE id=1 FOR UPDATE").Scan(&locked); err != nil {
		api.RespondFailure(w, r, err)
		return
	}

	status := "disabled"
	if input.Enabled {
		status = "active"
	}
	if creating {
		id = rand.Text()
		_, err = tx.ExecContext(ctx, "INSERT INTO admin_users (id,login_name,display_name,password_hash,role,status) VALUES (?,?,?,?,?,?)",
			id, input.Login, input.DisplayName, hash, input.Role, status)
	} else {
		var oldRole, oldStatus string
		err = tx.QueryRowContext(ctx, "SELECT role,status FROM admin_users WHERE id=? FOR UPDATE", id).Scan(&oldRole, &oldStatus)
		if errors.Is(err, sql.ErrNoRows) {
			api.Fail(w, r, http.StatusNotFound, "user_not_found", "账号不存在。", nil)
			return
		}
		if err != nil {
			api.RespondFailure(w, r, err)
			return
		}
		if removesActiveAdministrator(oldRole, oldStatus, input) {
			var administrators int
			err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM admin_users WHERE role='admin' AND status='active'").Scan(&administrators)
			if err != nil {
				api.RespondFailure(w, r, err)
				return
			}
			if administrators < 2 {
				api.Fail(w, r, http.StatusConflict, "last_administrator", "至少需要保留一个启用的管理员。", nil)
				return
			}
		}
		if hash == nil {
			_, err = tx.ExecContext(ctx, "UPDATE admin_users SET login_name=?,display_name=?,role=?,status=? WHERE id=?",
				input.Login, input.DisplayName, input.Role, status, id)
		} else {
			_, err = tx.ExecContext(ctx, "UPDATE admin_users SET login_name=?,display_name=?,password_hash=?,role=?,status=? WHERE id=?",
				input.Login, input.DisplayName, hash, input.Role, status, id)
		}
		if err == nil && (hash != nil || !input.Enabled || oldRole != input.Role) {
			_, err = tx.ExecContext(ctx, "UPDATE admin_sessions SET revoked_at=UTC_TIMESTAMP(6) WHERE user_id=? AND revoked_at IS NULL", id)
		}
	}
	var duplicate *mysql.MySQLError
	if errors.As(err, &duplicate) && duplicate.Number == 1062 {
		api.Fail(w, r, http.StatusConflict, "duplicate_login", "账号名已存在。", nil)
		return
	}
	if err == nil {
		err = storage.Audit(ctx, tx, api.User(r).ID, "account.save", "account", id, api.RequestID(r))
	}
	if err == nil {
		err = tx.Commit()
	}
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	responseStatus := http.StatusOK
	if creating {
		responseStatus = http.StatusCreated
	}
	api.OK(w, r, responseStatus, api.Identity{ID: id, Login: input.Login, DisplayName: input.DisplayName, Role: input.Role, Enabled: input.Enabled})
}

/*
removesActiveAdministrator 判断账号变更是否会减少当前启用的管理员，用于触发事务内最后管理员检查。
  - oldRole 为已保存的账号角色。
  - oldStatus 为已保存的账号启用状态。
  - input 为拟保存的新状态。
*/
func removesActiveAdministrator(oldRole, oldStatus string, input accountInput) bool {
	return oldRole == "admin" && oldStatus == "active" && (input.Role != "admin" || !input.Enabled)
}
