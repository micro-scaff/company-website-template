/*
本文件管理内容标识、后台列表与带乐观锁的分语言草稿。
*/
package cms

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"slices"
	"strings"

	"github.com/go-sql-driver/mysql"
	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
	"github.com/micro-scaff/company-website-template/server/internal/platform/storage"
)

/*
item 查询未删除内容标识，写操作可锁定对象防止并发删除与快照冲突。
  - ctx 控制数据库请求。
  - q 为数据库连接或事务。
  - id 为内容 ID。
  - lock 指示是否锁定记录。

返回内容类型、固定键和查询错误。
*/
func item(ctx context.Context, q storage.Queryer, id string, lock bool) (string, string, error) {
	var kind, key string
	statement := "SELECT kind,COALESCE(stable_key,'') FROM content_items WHERE id=? AND deleted_at IS NULL"
	if lock {
		statement += " FOR UPDATE"
	}
	err := q.QueryRowContext(ctx, statement, id).Scan(&kind, &key)
	return kind, key, err
}

/*
draftScope 校验普通语言与系统共用配置的对应关系。
  - ctx 控制数据库请求。
  - q 为数据库连接池或事务。
  - kind 为内容类型。
  - key 为固定键。
  - locale 为草稿目标语言。

返回查询错误或无效范围错误。
*/
func draftScope(ctx context.Context, q storage.Queryer, kind, key, locale string) error {
	if (kind == "site_config" && key == "global") != (locale == globalLocale) {
		return &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_content_locale", Message: "该语言与内容配置范围不匹配。"}
	}
	var found string
	return q.QueryRowContext(ctx, "SELECT code FROM languages WHERE code=?", locale).Scan(&found)
}

/*
createItem 在当前业务内容类型中建立稳定的内容标识。
  - ctx 控制数据库请求。
  - kind 为受支持的内容类型。
  - key 为可选固定键。
  - actor 为当前操作人。
  - requestID 为请求关联号。

返回内容元数据及写入错误。
*/
func (service *Service) createItem(ctx context.Context, kind, key string, actor api.Identity, requestID string) (map[string]string, error) {
	if !validKind(kind) || !validKey(kind, key) {
		return nil, &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_content_type", Message: "内容类型或固定标识无效。"}
	}
	if kind == "site_config" && actor.Role != "admin" {
		return nil, &api.Error{Status: http.StatusForbidden, Code: "forbidden", Message: "站点配置仅管理员可维护。"}
	}
	tx, err := service.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	id := rand.Text()
	_, err = tx.ExecContext(ctx, "INSERT INTO content_items (id,kind,stable_key) VALUES (?,?,NULLIF(?,''))", id, kind, key)
	var duplicate *mysql.MySQLError
	if errors.As(err, &duplicate) && duplicate.Number == 1062 && key != "" {
		findErr := tx.QueryRowContext(ctx, "SELECT id FROM content_items WHERE kind=? AND stable_key=? AND deleted_at IS NULL", kind, key).Scan(&id)
		if errors.Is(findErr, sql.ErrNoRows) {
			return nil, &api.Error{Status: http.StatusConflict, Code: "key_conflict", Message: "固定内容标识已经使用。"}
		}
		if findErr != nil {
			return nil, findErr
		}
		return map[string]string{"id": id, "kind": kind, "key": key}, nil
	}
	if err != nil {
		return nil, err
	}
	if err := storage.Audit(ctx, tx, actor.ID, "content.create", kind, id, requestID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return map[string]string{"id": id, "kind": kind, "key": key}, nil
}

/*
readDraft 返回后台指定内容和语言的草稿及当前发布记录。
  - ctx 控制数据库请求。
  - id 为稳定内容 ID。
  - locale 为草稿语言。
*/
func (service *Service) readDraft(ctx context.Context, id, locale string) (Draft, error) {
	kind, key, err := item(ctx, service.DB, id, false)
	if err != nil {
		return Draft{}, err
	}
	if err := draftScope(ctx, service.DB, kind, key, locale); err != nil {
		return Draft{}, err
	}
	return readDraftData(ctx, service.DB, Draft{ID: id, Kind: kind, Key: key, Locale: locale})
}

/*
readDraftData 在指定数据库连接中读草稿与当前发布快照。
  - ctx 控制数据库请求。
  - q 为数据库或当前事务。
  - draft 为已确认的内容及语言组合。
*/
func readDraftData(ctx context.Context, q storage.Queryer, draft Draft) (Draft, error) {
	draft.Status = "empty"
	var raw []byte
	err := q.QueryRowContext(ctx, "SELECT revision,payload FROM content_drafts WHERE item_id=? AND locale=?",
		draft.ID, draft.Locale).Scan(&draft.Revision, &raw)
	if err == nil {
		draft.Status = "draft"
		if err := json.Unmarshal(raw, &draft.Payload); err != nil {
			return draft, err
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return draft, err
	}
	const current = `SELECT p.id,p.draft_revision,p.snapshot,p.published_at FROM publication_heads h
		JOIN content_publications p ON p.id=h.publication_id
		WHERE h.item_id=? AND h.locale=? AND h.visibility=TRUE`
	publication, err := scanPublication(q.QueryRowContext(ctx, current, draft.ID, draft.Locale))
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return draft, err
	}
	draft.Publication = publication
	if publication != nil {
		draft.Status = "published"
		if draft.Revision != publication.DraftRevision {
			draft.Status = "changed"
		}
	} else if draft.Revision > 0 {
		var down bool
		err := q.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM publication_heads WHERE item_id=? AND locale=? AND visibility=FALSE)",
			draft.ID, draft.Locale).Scan(&down)
		if err != nil {
			return draft, err
		}
		if down {
			draft.Status = "unpublished"
		}
	}
	return draft, nil
}

/*
saveDraft 以传入版本保存草稿并原子更新草稿媒体引用。
  - ctx 控制数据库请求。
  - id 为稳定内容 ID。
  - locale 为草稿语言。
  - revision 为调用方最后读到的草稿版本，新建为 0。
  - payload 为完整的草稿数据。
  - actor 为操作者。
  - requestID 为请求关联编号。

返回保存后的草稿或 409 版本冲突。
*/
func (service *Service) saveDraft(ctx context.Context, id, locale string, revision int, payload Payload, actor api.Identity, requestID string) (Draft, error) {
	tx, err := service.DB.BeginTx(ctx, nil)
	if err != nil {
		return Draft{}, err
	}
	defer tx.Rollback()
	kind, key, err := item(ctx, tx, id, true)
	if err != nil {
		return Draft{}, err
	}
	if kind == "site_config" && actor.Role != "admin" {
		return Draft{}, &api.Error{Status: http.StatusForbidden, Code: "forbidden", Message: "站点配置仅管理员可维护。"}
	}
	if err := draftScope(ctx, tx, kind, key, locale); err != nil {
		return Draft{}, err
	}
	if err := validatePayload(kind, key, payload, false); err != nil {
		return Draft{}, err
	}
	assets, err := validateAssets(ctx, tx, payload)
	if err != nil {
		return Draft{}, err
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return Draft{}, err
	}
	var draftID string
	currentRevision := 0
	err = tx.QueryRowContext(ctx, "SELECT id,revision FROM content_drafts WHERE item_id=? AND locale=? FOR UPDATE", id, locale).
		Scan(&draftID, &currentRevision)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return Draft{}, err
	}
	if revision != currentRevision {
		return Draft{}, revisionConflict()
	}
	if currentRevision == 0 {
		draftID = rand.Text()
		_, err = tx.ExecContext(ctx, "INSERT INTO content_drafts (id,item_id,locale,payload,revision,updated_by) VALUES (?,?,?,?,1,?)",
			draftID, id, locale, string(raw), actor.ID)
	} else {
		_, err = tx.ExecContext(ctx, "UPDATE content_drafts SET payload=?,revision=revision+1,updated_by=?,updated_at=UTC_TIMESTAMP(6) WHERE id=?",
			string(raw), actor.ID, draftID)
	}
	if err != nil {
		return Draft{}, err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM draft_media_refs WHERE draft_id=?", draftID); err != nil {
		return Draft{}, err
	}
	for _, asset := range assets {
		_, err := tx.ExecContext(ctx, "INSERT INTO draft_media_refs (draft_id,asset_id) VALUES (?,?)", draftID, asset)
		if err != nil {
			return Draft{}, err
		}
	}
	if err := storage.Audit(ctx, tx, actor.ID, "draft.save", kind, id, requestID); err != nil {
		return Draft{}, err
	}
	draft, err := readDraftData(ctx, tx, Draft{ID: id, Kind: kind, Key: key, Locale: locale})
	if err != nil {
		return Draft{}, err
	}
	return draft, tx.Commit()
}

/*
revisionConflict 返回要求调用方重新读取草稿的冲突错误。
*/
func revisionConflict() error {
	return &api.Error{Status: http.StatusConflict, Code: "revision_conflict", Message: "该草稿已变更，请重新加载后重试。"}
}

/*
payloadAssetFields 提取正文、联系方式及其他内容中引用的图片。
  - payload 为草稿或发布快照。

返回以资源 ID 索引的字段路径，便于检查公开引用及定位错误。
*/
func payloadAssetFields(payload Payload) map[string]string {
	fields := make(map[string]string)
	add := func(id, field string) {
		if id != "" && fields[id] == "" {
			fields[id] = field
		}
	}
	add(payload.CoverID, "coverId")
	for _, key := range []string{"logoId", "faviconId", "contactQrId"} {
		add(payload.Fields[key], "fields."+key)
	}
	for line := range strings.SplitSeq(payload.Body, "\n") {
		if match := bodyImage.FindStringSubmatch(strings.TrimSuffix(line, "\r")); match != nil {
			add(match[1], "body")
		}
	}
	for index, contact := range payload.Contacts {
		if contact.QRID != "" {
			add(contact.QRID, fmt.Sprintf("contacts.%d.qrId", index))
		}
	}
	for index, module := range payload.Modules {
		prefix := fmt.Sprintf("modules.%d.", index)
		add(module.AssetID, prefix+"assetId")
		add(module.MobileAssetID, prefix+"mobileAssetId")
		for position, entry := range module.Items {
			if entry.AssetID != "" {
				add(entry.AssetID, fmt.Sprintf("%sitems.%d.assetId", prefix, position))
			}
		}
	}
	return fields
}

/*
validateAssets 确认草稿及快照只引用已上传的存在资源。
  - ctx 控制数据库请求。
  - tx 为当前保存或发布事务。
  - payload 为待保存或发布的内容。

返回按稳定顺序锁定的图片 ID，或带具体字段的校验错误。
*/
func validateAssets(ctx context.Context, tx *sql.Tx, payload Payload) ([]string, error) {
	fields := payloadAssetFields(payload)
	assets := slices.Sorted(maps.Keys(fields))
	problems := make(map[string]string)
	for _, id := range assets {
		var resource string
		err := tx.QueryRowContext(ctx, "SELECT id FROM media_assets WHERE id=? FOR SHARE", id).Scan(&resource)
		if errors.Is(err, sql.ErrNoRows) {
			problems[fields[id]] = "图片不存在，请重新选择或上传。"
			continue
		}
		if err != nil {
			return nil, err
		}
	}
	if len(problems) > 0 {
		return nil, &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_media", Message: "内容关联的图片不存在。", Fields: problems}
	}
	return assets, nil
}

/*
adminList 读取内容管理行和目标语言当前工作状态。
  - ctx 控制数据库请求。
  - kind 为管理中的内容类型。
  - locale 为目标语言。
  - search 为标题搜索。
  - key 为可选固定标识。
  - status 为可选工作状态。
  - page 为页码。
  - size 为页大小。
*/
func (service *Service) adminList(ctx context.Context, kind, locale, search, key, status string, page, size int) (api.Page[Entry], error) {
	result := api.Page[Entry]{Page: page, PageSize: size, Items: make([]Entry, 0)}
	if !validKind(kind) || !slices.Contains([]string{"", "empty", "draft", "published", "changed", "unpublished"}, status) {
		return result, &api.Error{Status: http.StatusBadRequest, Code: "invalid_content_filter", Message: "内容类型或状态筛选无效。"}
	}
	const from = ` FROM content_items i LEFT JOIN content_drafts d ON d.item_id=i.id AND d.locale=?
		LEFT JOIN publication_heads h ON h.item_id=i.id AND h.locale=?
		LEFT JOIN content_publications p ON p.id=h.publication_id
		WHERE i.kind=? AND i.deleted_at IS NULL`
	const state = `CASE WHEN d.id IS NULL THEN 'empty' WHEN h.publication_id IS NULL THEN 'draft'
		WHEN h.visibility=FALSE THEN 'unpublished' WHEN d.revision=p.draft_revision THEN 'published' ELSE 'changed' END`
	const title = "COALESCE(JSON_UNQUOTE(JSON_EXTRACT(d.payload,'$.title')),'')"
	where := from
	args := []any{locale, locale, kind}
	if key != "" {
		where += " AND i.stable_key=?"
		args = append(args, key)
	}
	if kind == "site_config" {
		if locale == globalLocale {
			where += " AND i.stable_key='global'"
		} else {
			where += " AND i.stable_key='site'"
		}
	}
	if status != "" {
		where += " AND " + state + "=?"
		args = append(args, status)
	}
	if strings.TrimSpace(search) != "" {
		where += " AND " + title + " LIKE ? ESCAPE '!'"
		args = append(args, "%"+api.EscapeSearch(strings.TrimSpace(search))+"%")
	}
	if err := service.DB.QueryRowContext(ctx, "SELECT COUNT(*)"+where, args...).Scan(&result.Total); err != nil {
		return result, err
	}
	query := "SELECT i.id,i.kind,COALESCE(i.stable_key,'')," + state + ",COALESCE(d.updated_at,i.created_at)," + title + where +
		" ORDER BY COALESCE(d.updated_at,i.created_at) DESC,i.id LIMIT ? OFFSET ?"
	rows, err := service.DB.QueryContext(ctx, query, append(args, size, (page-1)*size)...)
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		entry := Entry{Locale: locale}
		if err := rows.Scan(&entry.ID, &entry.Kind, &entry.Key, &entry.Status, &entry.UpdatedAt, &entry.Title); err != nil {
			return result, err
		}
		result.Items = append(result.Items, entry)
	}
	return result, rows.Err()
}
