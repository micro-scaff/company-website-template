/*
本文件实现带幂等约束的不可变发布、查询历史和内容下架。
*/
package cms

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
	"github.com/micro-scaff/company-website-template/server/internal/platform/storage"
)

const publicationFields = "id,draft_revision,snapshot,published_at"

/*
scanPublication 解码单条发布历史快照。
  - row 为可扫描的数据库结果。
*/
func scanPublication(row interface{ Scan(...any) error }) (*Publication, error) {
	var result Publication
	var raw []byte
	err := row.Scan(&result.ID, &result.DraftRevision, &raw, &result.PublishedAt)
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(raw, &result.Payload); err != nil {
		return nil, err
	}
	return &result, nil
}

/*
publish 校验当前草稿，原子写入不可变快照、生效指向、引用和审计。
  - ctx 控制数据库请求。
  - id 为稳定内容标识。
  - locale 为要发布的语言。
  - revision 为用户已阅草稿版本。
  - idempotencyKey 为同一次发布请求重试时保持不变的键。
  - actor 为发布者 ID。
  - requestID 为请求关联编号。

返回发布快照或冲突、验证错误。
*/
func (service *Service) publish(ctx context.Context, id, locale string, revision int, idempotencyKey, actor, requestID string) (*Publication, error) {
	if revision < 1 || len(idempotencyKey) < 8 || len(idempotencyKey) > 128 || strings.ContainsAny(idempotencyKey, " \t\r\n") {
		return nil, &api.Error{Status: http.StatusBadRequest, Code: "invalid_publication", Message: "发布需要有效草稿版本和 Idempotency-Key。"}
	}
	tx, err := service.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	lock, err := lockRuntime(ctx, tx)
	if err != nil || lock != 1 {
		return nil, err
	}
	kind, key, err := item(ctx, tx, id, true)
	if err != nil {
		return nil, err
	}
	if err := draftScope(ctx, tx, kind, key, locale); err != nil {
		return nil, err
	}
	scope := "publish:" + id + ":" + locale
	keyHash := sha256.Sum256([]byte(idempotencyKey))
	requestHash := sha256.Sum256([]byte(strconv.Itoa(revision)))
	var previousHash []byte
	var previousID string
	var expires time.Time
	err = tx.QueryRowContext(ctx, "SELECT request_hash,result_id,expires_at FROM idempotency_records WHERE scope=? AND key_hash=? FOR UPDATE",
		scope, keyHash[:]).Scan(&previousHash, &previousID, &expires)
	if err == nil && time.Now().UTC().Before(expires) {
		if !bytes.Equal(previousHash, requestHash[:]) {
			return nil, &api.Error{Status: http.StatusConflict, Code: "idempotency_conflict", Message: "幂等键已经用于不同发布请求。"}
		}
		return scanPublication(tx.QueryRowContext(ctx, "SELECT "+publicationFields+" FROM content_publications WHERE id=?", previousID))
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}

	var currentRevision int
	var raw []byte
	err = tx.QueryRowContext(ctx, "SELECT revision,payload FROM content_drafts WHERE item_id=? AND locale=? FOR UPDATE", id, locale).
		Scan(&currentRevision, &raw)
	if errors.Is(err, sql.ErrNoRows) || err == nil && currentRevision != revision {
		return nil, revisionConflict()
	}
	if err != nil {
		return nil, err
	}
	var payload Payload
	if err := json.Unmarshal(raw, &payload); err != nil {
		return nil, err
	}
	if err := validatePayload(kind, key, payload, true); err != nil {
		return nil, err
	}
	if kind == "ui_dictionary" {
		enabled, err := languageEnabled(ctx, tx, locale)
		if err != nil {
			return nil, err
		}
		if enabled {
			if err := service.validateDictionary(payload.Dictionary); err != nil {
				return nil, err
			}
		}
	}
	assets := payloadAssets(payload)
	if err := validateAssets(ctx, tx, assets); err != nil {
		return nil, err
	}
	references, err := validateRelations(ctx, tx, locale, payload)
	if err != nil {
		return nil, err
	}

	publication, err := scanPublication(tx.QueryRowContext(ctx, "SELECT "+publicationFields+
		" FROM content_publications WHERE item_id=? AND locale=? AND draft_revision=?", id, locale, revision))
	if errors.Is(err, sql.ErrNoRows) {
		publication, err = addPublication(ctx, tx, id, locale, revision, raw, payload, assets, references, actor)
	}
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO publication_heads (item_id,locale,publication_id,visibility)
		VALUES (?,?,?,TRUE) ON DUPLICATE KEY UPDATE publication_id=?,visibility=TRUE,revision=revision+1`,
		id, locale, publication.ID, publication.ID); err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO idempotency_records (scope,key_hash,request_hash,result_id,expires_at)
		VALUES (?,?,?,?,UTC_TIMESTAMP(6)+INTERVAL 1 DAY)
		ON DUPLICATE KEY UPDATE request_hash=?,result_id=?,expires_at=UTC_TIMESTAMP(6)+INTERVAL 1 DAY`,
		scope, keyHash[:], requestHash[:], publication.ID, requestHash[:], publication.ID); err != nil {
		return nil, err
	}
	if err := storage.Audit(ctx, tx, actor, "content.publish", kind, id, requestID); err != nil {
		return nil, err
	}
	return publication, tx.Commit()
}

/*
lockRuntime 与语言启停和发布配合，锁定同一个站点运行记录。
  - ctx 控制数据库请求。
  - tx 为当前事务。

返回站点运行记录主键或数据库错误。
*/
func lockRuntime(ctx context.Context, tx *sql.Tx) (int, error) {
	var id int
	err := tx.QueryRowContext(ctx, "SELECT id FROM site_runtime WHERE id=1 FOR UPDATE").Scan(&id)
	return id, err
}

/*
addPublication 写入首次发布该草稿版本产生的快照及历史资源关联。
  - ctx 控制数据库请求。
  - tx 为当前发布事务。
  - id 为稳定内容标识。
  - locale 为发布语言。
  - revision 为草稿版本。
  - raw 为完整 JSON 快照。
  - payload 为已验证的内容字段。
  - assets 为图片资源标识。
  - references 为内容关联标识。
  - actor 为发布者 ID。
*/
func addPublication(ctx context.Context, tx *sql.Tx, id, locale string, revision int, raw []byte, payload Payload, assets, references []string, actor string) (*Publication, error) {
	publicationID := rand.Text()
	_, err := tx.ExecContext(ctx, `INSERT INTO content_publications
		(id,item_id,locale,draft_revision,snapshot,sort_order,category_id,is_open,published_by)
		VALUES (?,?,?,?,?,?,NULLIF(?,''),?,?)`,
		publicationID, id, locale, revision, string(raw), payload.SortOrder, payload.CategoryID, payload.Open, actor)
	if err != nil {
		return nil, err
	}
	for _, asset := range assets {
		_, err := tx.ExecContext(ctx, "INSERT INTO publication_media_refs (publication_id,asset_id) VALUES (?,?)", publicationID, asset)
		if err != nil {
			return nil, err
		}
	}
	for _, reference := range references {
		_, err := tx.ExecContext(ctx, "INSERT INTO publication_refs (publication_id,target_item_id) VALUES (?,?)", publicationID, reference)
		if err != nil {
			return nil, err
		}
	}
	return scanPublication(tx.QueryRowContext(ctx, "SELECT "+publicationFields+" FROM content_publications WHERE id=?", publicationID))
}

/*
validateRelations 检查分类和模块卡片引用的对象及类型。
  - ctx 控制数据库执行。
  - tx 为发布事务。
  - locale 为当前发布语言；分类需具备同语言的生效版本。
  - payload 为验证后的草稿。

返回有效关系对象 ID 或数据错误。
*/
func validateRelations(ctx context.Context, tx *sql.Tx, locale string, payload Payload) ([]string, error) {
	relations := make([]string, 0)
	if payload.CategoryID != "" {
		var available bool
		err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM content_items i JOIN publication_heads h ON h.item_id=i.id
			WHERE i.id=? AND i.kind='category' AND i.deleted_at IS NULL AND h.locale=? AND h.visibility=TRUE)`,
			payload.CategoryID, locale).Scan(&available)
		if err != nil {
			return nil, err
		}
		if !available {
			return nil, &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_category",
				Message: "请先发布该语言的分类，或更换、清除关联后重试。", Fields: map[string]string{"categoryId": "分类在此语言下还没有已发布版本。"}}
		}
		relations = append(relations, payload.CategoryID)
	}
	for _, module := range payload.Modules {
		for _, entry := range module.Items {
			if entry.ContentID == "" {
				continue
			}
			targetKind, _, err := item(ctx, tx, entry.ContentID, false)
			if errors.Is(err, sql.ErrNoRows) || err == nil && (!slices.Contains([]string{"page", "service", "product", "article", "job"}, targetKind) ||
				module.Type == "services" && targetKind != "service") {
				return nil, &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_relation", Message: "配置内容关联不存在或类型无效。"}
			}
			if err != nil {
				return nil, err
			}
			relations = append(relations, entry.ContentID)
		}
	}
	slices.Sort(relations)
	return slices.Compact(relations), nil
}

/*
history 读取某条内容的指定语言所有发布版本。
  - ctx 控制数据库请求。
  - id 为稳定内容标识。
  - locale 为查询语言。
*/
func (service *Service) history(ctx context.Context, id, locale string) ([]Publication, error) {
	kind, key, err := item(ctx, service.DB, id, false)
	if err != nil {
		return nil, err
	}
	if err := draftScope(ctx, service.DB, kind, key, locale); err != nil {
		return nil, err
	}
	rows, err := service.DB.QueryContext(ctx, "SELECT "+publicationFields+
		" FROM content_publications WHERE item_id=? AND locale=? ORDER BY draft_revision DESC", id, locale)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]Publication, 0)
	for rows.Next() {
		publication, err := scanPublication(rows)
		if err != nil {
			return nil, err
		}
		result = append(result, *publication)
	}
	return result, rows.Err()
}

/*
changeVisibility 执行对应语言下架或内容逻辑删除，保留发布历史。
  - ctx 控制数据库请求。
  - id 为稳定内容标识。
  - locale 为目标语言，逻辑删除时留空。
  - removing 指示是否影响整个内容对象。
  - actor 为操作人 ID。
  - requestID 为请求关联编号。
*/
func (service *Service) changeVisibility(ctx context.Context, id, locale string, removing bool, actor, requestID string) error {
	tx, err := service.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := lockRuntime(ctx, tx); err != nil {
		return err
	}
	kind, key, err := item(ctx, tx, id, true)
	if err != nil {
		return err
	}
	action := "content.unpublish"
	if removing {
		if kind == "page" || kind == "site_config" || kind == "ui_dictionary" {
			return &api.Error{Status: http.StatusConflict, Code: "fixed_content", Message: "预设的页面及配置无法删除。"}
		}
		if kind == "category" {
			if err := checkCategoryRemoval(ctx, tx, id, ""); err != nil {
				return err
			}
		}
		action = "content.delete"
		if _, err := tx.ExecContext(ctx, "UPDATE content_items SET deleted_at=UTC_TIMESTAMP(6) WHERE id=?", id); err != nil {
			return err
		}
	} else {
		if err := draftScope(ctx, tx, kind, key, locale); err != nil {
			return err
		}
		enabled, err := languageEnabled(ctx, tx, locale)
		if err != nil {
			return err
		}
		if enabled && (kind == "ui_dictionary" || kind == "page" && key == "home") || kind == "site_config" && key == "global" {
			return &api.Error{Status: http.StatusConflict, Code: "required_site_content", Message: "该内容是公开站点的必需配置。"}
		}
		if kind == "category" {
			if err := checkCategoryRemoval(ctx, tx, id, locale); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, "UPDATE publication_heads SET visibility=FALSE,revision=revision+1 WHERE item_id=? AND locale=? AND visibility=TRUE", id, locale); err != nil {
			return err
		}
	}
	if err := storage.Audit(ctx, tx, actor, action, kind, id, requestID); err != nil {
		return err
	}
	return tx.Commit()
}

/*
checkCategoryRemoval 保护已被当前可见发布引用的分类，历史和下架版本无需解除关联。
  - ctx 控制数据库请求。
  - tx 为已经持有站点运行锁的内容事务。
  - id 为待操作分类的稳定标识。
  - locale 为下架语言。留空表示删除前检查所有语言。

返回数据库错误、分类仍在使用的冲突，或 nil。
*/
func checkCategoryRemoval(ctx context.Context, tx *sql.Tx, id, locale string) error {
	query := `SELECT EXISTS(SELECT 1 FROM content_publications p
		JOIN publication_heads h ON h.item_id=p.item_id AND h.locale=p.locale AND h.publication_id=p.id
		JOIN content_items i ON i.id=p.item_id
		WHERE p.category_id=? AND h.visibility=TRUE AND i.deleted_at IS NULL`
	args := []any{id}
	if locale != "" {
		query += " AND p.locale=?"
		args = append(args, locale)
	}
	var referenced bool
	if err := tx.QueryRowContext(ctx, query+")", args...).Scan(&referenced); err != nil {
		return err
	}
	if referenced {
		return &api.Error{Status: http.StatusConflict, Code: "category_in_use",
			Message: "当前已发布内容仍在使用此分类。请先更换或清空分类并重新发布内容，或下架引用此分类的内容。"}
	}
	return nil
}
