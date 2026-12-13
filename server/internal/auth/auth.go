/*
Package auth 管理后台账号、服务端会话和权限。
*/
package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"errors"
	"net"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
	"golang.org/x/crypto/bcrypt"
)

const CookieName = "website_session"

var loginName = regexp.MustCompile(`^[[:alnum:]][[:alnum:]_.@-]{2,79}$`)

/*
Service 持有后台认证数据库、可信站点地址和单进程登录限速状态。
*/
type Service struct {
	db        *sql.DB
	origin    string
	secure    bool
	ttl       time.Duration
	idle      time.Duration
	dummyHash []byte
	mutex     sync.Mutex
	attempts  map[string]attempt
}

type attempt struct {
	count  int
	expiry time.Time
}

/*
New 创建后台会话服务，要求可解析的同源站点配置。
  - db 为数据库连接池。
  - origin 为前端可访问的 HTTP 或 HTTPS 来源。
  - ttl 为会话总期限。
  - idle 为会话闲置期限。

返回认证服务或配置错误。
*/
func New(db *sql.DB, origin string, ttl, idle time.Duration) (*Service, error) {
	parsed, err := url.Parse(origin)
	if err != nil || parsed.Hostname() == "" || (parsed.Scheme != "http" && parsed.Scheme != "https") ||
		parsed.User != nil || parsed.RawQuery != "" || parsed.ForceQuery || parsed.Fragment != "" ||
		(parsed.Path != "" && parsed.Path != "/") {
		return nil, errors.New("SITE_ORIGIN 必须为 HTTP 或 HTTPS 站点来源")
	}
	dummyHash, err := bcrypt.GenerateFromPassword([]byte(rand.Text()), bcrypt.DefaultCost)
	if err != nil {
		return nil, err
	}
	return &Service{
		db: db, origin: parsed.Scheme + "://" + parsed.Host, secure: parsed.Scheme == "https",
		ttl: ttl, idle: idle, dummyHash: dummyHash, attempts: make(map[string]attempt),
	}, nil
}

/*
Register 注册登录、退出、当前用户和管理员账号入口。
  - mux 为 HTTP 路由器。
*/
func (service *Service) Register(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/v1/admin/auth/login", service.login)
	mux.HandleFunc("POST /api/v1/admin/auth/logout", service.Protect(false, service.logout))
	mux.HandleFunc("GET /api/v1/admin/me", service.Protect(false, service.me))
	mux.HandleFunc("GET /api/v1/admin/users", service.Protect(true, service.listUsers))
	mux.HandleFunc("POST /api/v1/admin/users", service.Protect(true, service.createUser))
	mux.HandleFunc("PUT /api/v1/admin/users/{id}", service.Protect(true, service.updateUser))
}

/*
Protect 检查会话当前身份、管理员权限和写操作的请求来源与 CSRF。
  - administrator 表示路由是否仅允许管理员。
  - next 是通过校验后执行的业务处理器。

返回可直接加入路由表的 HTTP 处理器。
*/
func (service *Service) Protect(administrator bool, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		user, err := service.session(r)
		if errors.Is(err, sql.ErrNoRows) {
			api.Fail(w, r, http.StatusUnauthorized, "unauthenticated", "请先登录后台。", nil)
			return
		}
		if err != nil {
			api.RespondFailure(w, r, err)
			return
		}
		if administrator && user.Role != "admin" {
			api.Fail(w, r, http.StatusForbidden, "forbidden", "当前账号没有该操作权限。", nil)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			token := r.Header.Get("X-CSRF-Token")
			if r.Header.Get("Origin") != service.origin || subtle.ConstantTimeCompare([]byte(token), []byte(user.CSRFToken)) != 1 {
				api.Fail(w, r, http.StatusForbidden, "invalid_csrf", "请求来源或会话校验无效。", nil)
				return
			}
		}
		next(w, api.WithUser(r, user))
	}
}

/*
session 按 cookie 摘要核对未过期会话和实时账号权限，并延长闲置有效期。
  - r 为当前请求。

返回账号身份，未登录返回 sql.ErrNoRows。
*/
func (service *Service) session(r *http.Request) (api.Identity, error) {
	cookie, err := r.Cookie(CookieName)
	if err != nil || len(cookie.Value) < 26 || len(cookie.Value) > 64 {
		return api.Identity{}, sql.ErrNoRows
	}
	hash := sha256.Sum256([]byte(cookie.Value))
	now := time.Now().UTC()
	var user api.Identity
	const query = `SELECT u.id,u.login_name,u.display_name,u.role,(u.status='active'),s.csrf_secret
		FROM admin_sessions s JOIN admin_users u ON u.id=s.user_id
		WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>? AND s.idle_expires_at>? AND u.status='active'`
	err = service.db.QueryRowContext(r.Context(), query, hash[:], now, now).
		Scan(&user.ID, &user.Login, &user.DisplayName, &user.Role, &user.Enabled, &user.CSRFToken)
	if err != nil {
		return api.Identity{}, err
	}
	_, err = service.db.ExecContext(r.Context(), `UPDATE admin_sessions
		SET idle_expires_at=GREATEST(idle_expires_at,LEAST(expires_at,?))
		WHERE token_hash=? AND revoked_at IS NULL`, now.Add(service.idle), hash[:])
	return user, err
}

/*
login 校验来源、频率及口令，成功后生成新的服务端会话。
  - w 为响应写入器。
  - r 为后台登录请求。
*/
func (service *Service) login(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Origin") != service.origin {
		api.Fail(w, r, http.StatusForbidden, "invalid_origin", "请求来源无效。", nil)
		return
	}
	var input struct {
		Login    string `json:"login"`
		Password string `json:"password"`
	}
	if err := api.Decode(w, r, &input); err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		ip = r.RemoteAddr
	}
	if !service.allowAttempt(ip) {
		w.Header().Set("Retry-After", "60")
		api.Fail(w, r, http.StatusTooManyRequests, "rate_limited", "登录尝试过于频繁，请稍后重试。", nil)
		return
	}

	var user api.Identity
	var password []byte
	const query = "SELECT id,login_name,display_name,role,(status='active'),password_hash FROM admin_users WHERE login_name=?"
	err = service.db.QueryRowContext(r.Context(), query, strings.TrimSpace(input.Login)).
		Scan(&user.ID, &user.Login, &user.DisplayName, &user.Role, &user.Enabled, &password)
	if errors.Is(err, sql.ErrNoRows) {
		password = service.dummyHash
	} else if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	if len(input.Password) > 72 || bcrypt.CompareHashAndPassword(password, []byte(input.Password)) != nil || !user.Enabled {
		api.Fail(w, r, http.StatusUnauthorized, "invalid_credentials", "账号或密码不正确。", nil)
		return
	}

	token := rand.Text()
	user, expires, err := service.startSession(r.Context(), user.ID, password, token)
	if errors.Is(err, sql.ErrNoRows) {
		api.Fail(w, r, http.StatusUnauthorized, "invalid_credentials", "账号或密码不正确。", nil)
		return
	}
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	service.setCookie(w, token, expires, 0)
	api.OK(w, r, http.StatusOK, sessionData(user))
}

/*
startSession 在账号行锁内确认已验证的口令仍有效，并提交新会话。
  - ctx 控制数据库访问期限。
  - userID 是完成口令校验的账号。
  - verifiedPassword 是口令校验时读取的哈希。
  - token 是本次会话的随机凭据。

返回当前账号资料及会话期限。账号停用或口令已更新时返回 sql.ErrNoRows。
*/
func (service *Service) startSession(ctx context.Context, userID string, verifiedPassword []byte, token string) (api.Identity, time.Time, error) {
	var user api.Identity
	var expires time.Time
	tx, err := service.db.BeginTx(ctx, nil)
	if err != nil {
		return user, expires, err
	}
	defer tx.Rollback()

	var currentPassword []byte
	err = tx.QueryRowContext(ctx, `SELECT id,login_name,display_name,role,(status='active'),password_hash
		FROM admin_users WHERE id=? FOR UPDATE`, userID).
		Scan(&user.ID, &user.Login, &user.DisplayName, &user.Role, &user.Enabled, &currentPassword)
	if err != nil {
		return user, expires, err
	}
	if !user.Enabled || subtle.ConstantTimeCompare(currentPassword, verifiedPassword) != 1 {
		return user, expires, sql.ErrNoRows
	}

	hash := sha256.Sum256([]byte(token))
	user.CSRFToken = rand.Text()
	now := time.Now().UTC()
	expires = now.Add(service.ttl)
	_, err = tx.ExecContext(ctx, `INSERT INTO admin_sessions
		(token_hash,user_id,csrf_secret,expires_at,idle_expires_at) VALUES (?,?,?,?,?)`,
		hash[:], user.ID, user.CSRFToken, expires, now.Add(service.idle))
	if err != nil {
		return user, expires, err
	}
	return user, expires, tx.Commit()
}

/*
allowAttempt 对来源实施有界单进程短窗计数。
  - key 为真实连接来源地址。

返回是否允许继续验证登录。
*/
func (service *Service) allowAttempt(key string) bool {
	service.mutex.Lock()
	defer service.mutex.Unlock()
	now := time.Now()
	current := service.attempts[key]
	if !now.Before(current.expiry) {
		if len(service.attempts) >= 4096 {
			for item, entry := range service.attempts {
				if !now.Before(entry.expiry) {
					delete(service.attempts, item)
				}
			}
			if len(service.attempts) >= 4096 {
				return false
			}
		}
		current = attempt{expiry: now.Add(time.Minute)}
	}
	if current.count >= 30 {
		return false
	}
	current.count++
	service.attempts[key] = current
	return true
}

/*
setCookie 写入当前站点专用的 HttpOnly 会话 cookie。
  - w 为响应写入器。
  - value 为随机令牌。
  - expires 为绝对过期时间。
  - maxAge 为可选过期秒数，负值立即清除。
*/
func (service *Service) setCookie(w http.ResponseWriter, value string, expires time.Time, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: CookieName, Value: value, Path: "/", Secure: service.secure,
		HttpOnly: true, SameSite: http.SameSiteLaxMode, Expires: expires, MaxAge: maxAge,
	})
}

/*
logout 撤销当前会话并清除 cookie。
  - w 为响应写入器。
  - r 为已通过会话与 CSRF 校验的请求。
*/
func (service *Service) logout(w http.ResponseWriter, r *http.Request) {
	cookie, err := r.Cookie(CookieName)
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	hash := sha256.Sum256([]byte(cookie.Value))
	_, err = service.db.ExecContext(r.Context(), "UPDATE admin_sessions SET revoked_at=UTC_TIMESTAMP(6) WHERE token_hash=?", hash[:])
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	service.setCookie(w, "", time.Unix(0, 0), -1)
	api.OK(w, r, http.StatusOK, nil)
}

/*
me 返回已验证的当前账号和可用能力。
  - w 为响应写入器。
  - r 为已认证请求。
*/
func (service *Service) me(w http.ResponseWriter, r *http.Request) {
	api.OK(w, r, http.StatusOK, sessionData(api.User(r)))
}

/*
sessionData 从服务端角色派生当前会话的界面能力。
  - user 为当前有效账号。

返回账号、CSRF token 和能力数组。
*/
func sessionData(user api.Identity) map[string]any {
	capabilities := []string{"content.read", "content.write", "content.preview", "media.upload"}
	if user.Role == "admin" {
		capabilities = append(capabilities, "content.publish", "content.delete", "site.manage", "language.manage", "users.manage", "leads.read", "leads.export")
	}
	return map[string]any{"user": user, "csrfToken": user.CSRFToken, "capabilities": capabilities}
}

/*
accountInput 描述后台账号创建与更新字段。
*/
type accountInput struct {
	Login       string `json:"login"`
	DisplayName string `json:"displayName"`
	Role        string `json:"role"`
	Enabled     bool   `json:"enabled"`
	Password    string `json:"password"`
}

/*
validateAccount 核对账号字段和 bcrypt 可接受的口令长度。
  - input 为待创建或更新的账号。
  - requirePassword 指示是否必须提供口令。

返回字段无效错误或 nil。
*/
func validateAccount(input accountInput, requirePassword bool) error {
	fields := make(map[string]string)
	if !loginName.MatchString(input.Login) {
		fields["login"] = "请输入 3 至 80 位账号字符。"
	}
	if input.DisplayName == "" || utf8.RuneCountInString(input.DisplayName) > 120 {
		fields["displayName"] = "请输入显示名称，最多 120 字符。"
	}
	if input.Role != "admin" && input.Role != "editor" {
		fields["role"] = "请选择管理员或编辑。"
	}
	if requirePassword || input.Password != "" {
		if utf8.RuneCountInString(input.Password) < 12 || len(input.Password) > 72 {
			fields["password"] = "口令需至少 12 字符且不超过 72 字节。"
		}
	}
	if len(fields) > 0 {
		return &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_account", Message: "请检查账号字段。", Fields: fields}
	}
	return nil
}

/*
Bootstrap 插入需保护传入的首个管理员口令，已有同名账号时保持不变。
  - ctx 控制数据库执行。
  - db 是项目数据库连接池。
  - login 为管理员账号。
  - displayName 为管理员显示名称。
  - password 为受保护输入的初始口令。

返回账号 ID 或错误。
*/
func Bootstrap(ctx context.Context, db *sql.DB, login, displayName, password string) (string, error) {
	var id string
	err := db.QueryRowContext(ctx, "SELECT id FROM admin_users WHERE login_name=? AND role='admin' AND status='active'", login).Scan(&id)
	if err == nil {
		return id, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return "", err
	}
	input := accountInput{Login: login, DisplayName: displayName, Password: password, Role: "admin", Enabled: true}
	if err := validateAccount(input, true); err != nil {
		return "", err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return "", err
	}
	id = rand.Text()
	_, err = db.ExecContext(ctx, "INSERT INTO admin_users (id,login_name,display_name,password_hash,role,status) VALUES (?,?,?,?,'admin','active')",
		id, login, displayName, hash)
	return id, err
}
