/*
本文件实现三类访客表单、幂等提交和管理端留资读取。
*/
package engagement

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/mail"
	"net/url"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/micro-scaff/company-website-template/server/internal/cms"
	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
)

const leadColumns = "id, type, locale, source_path, COALESCE(related_item_id, ''), name, phone, email, payload, created_at"

var (
	leadSections = map[string]string{"consultation": "contact", "partnership": "partners", "application": "careers"}
	telephone    = regexp.MustCompile(`^\+?[0-9(). -]+$`)
	idemKey      = regexp.MustCompile(`^[a-zA-Z0-9_:-]{16,128}$`)
)

/*
leadInput 保存三类表单共用字段与各类型的预设字段。
*/
type leadInput struct {
	Locale     string `json:"locale"`
	SourcePath string `json:"sourcePath"`
	RelatedID  string `json:"relatedId"`
	Name       string `json:"name"`
	Phone      string `json:"phone"`
	Email      string `json:"email"`
	leadFields
}

type leadFields struct {
	Company         string `json:"company"`
	Country         string `json:"country"`
	Intent          string `json:"intent"`
	Message         string `json:"message"`
	PrivacyAccepted bool   `json:"privacyAccepted"`
}

type leadRecord struct {
	ID        string    `json:"id"`
	Type      string    `json:"type"`
	CreatedAt time.Time `json:"createdAt"`
	leadInput
}

type leadFilter struct {
	where string
	args  []any
}

/*
allowLead 限制单进程内来自直接连接地址的写入频率。
  - address 是不含端口的 HTTP 对端地址。
  - now 是服务器当前时间。

返回此次提交是否仍在额度内。
*/
func (s *Service) allowLead(address string, now time.Time) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	window, exists := s.windows[address]
	if !exists && len(s.windows) >= 4096 {
		for key, known := range s.windows {
			if !now.Before(known.remaining) {
				delete(s.windows, key)
			}
		}
		if len(s.windows) >= 4096 {
			return false
		}
	}
	if !now.Before(window.remaining) {
		window = rateWindow{remaining: now.Add(time.Minute)}
	}
	if window.count >= 30 {
		return false
	}
	window.count++
	s.windows[address] = window
	return true
}

/*
normalizeLead 去掉字段首尾空白并验证三个预设表单的基本输入。
  - input 是要规范化的表单。
  - kind 是留资类型。

返回按字段名索引的验证问题。没有问题时返回空映射。
*/
func normalizeLead(input *leadInput, kind string) map[string]string {
	fields := map[string]string{}
	for _, field := range []struct {
		key   string
		value *string
		max   int
	}{
		{"locale", &input.Locale, 35}, {"sourcePath", &input.SourcePath, 500}, {"relatedId", &input.RelatedID, 64},
		{"name", &input.Name, 120}, {"phone", &input.Phone, 40}, {"email", &input.Email, 254},
		{"company", &input.Company, 200}, {"country", &input.Country, 100}, {"intent", &input.Intent, 2000}, {"message", &input.Message, 4000},
	} {
		*field.value = strings.TrimSpace(*field.value)
		if utf8.RuneCountInString(*field.value) > field.max {
			fields[field.key] = "内容超过允许长度"
		}
	}
	if input.Name == "" {
		fields["name"] = "请填写姓名或联系人"
	}
	if input.Phone == "" && input.Email == "" {
		fields["phone"] = "请至少填写手机号或邮箱"
	}
	if input.Phone != "" {
		digits := 0
		for _, character := range input.Phone {
			if character >= '0' && character <= '9' {
				digits++
			}
		}
		if digits < 6 || digits > 18 || !telephone.MatchString(input.Phone) {
			fields["phone"] = "请填写有效的联系电话"
		}
	}
	if input.Email != "" {
		parsed, err := mail.ParseAddress(input.Email)
		if err != nil || parsed.Address != input.Email {
			fields["email"] = "请填写有效的邮箱地址"
		}
	}
	if input.Locale == "" || input.Locale == "und" || strings.ContainsAny(input.Locale, "/?#%") {
		fields["locale"] = "请选择有效的站点语言"
	}
	currentPath := "/" + input.Locale
	page, err := url.ParseRequestURI(input.SourcePath)
	if err != nil || page.IsAbs() || page.Host != "" || strings.HasPrefix(page.Path, "//") ||
		(page.Path != currentPath && !strings.HasPrefix(page.Path, currentPath+"/")) {
		fields["sourcePath"] = "来源页面无效"
	}
	switch kind {
	case "partnership":
		if input.Company == "" {
			fields["company"] = "请填写公司名称"
		}
		if input.Country == "" {
			fields["country"] = "请填写国家或地区"
		}
		if input.Intent == "" {
			fields["intent"] = "请填写合作意向"
		}
	case "application":
		if input.RelatedID == "" {
			fields["relatedId"] = "请选择应聘岗位"
		}
		if input.Company != "" {
			fields["company"] = "应聘登记不接收该字段"
		}
		fallthrough
	case "consultation":
		if input.Intent != "" {
			fields["intent"] = "此表单不接收该字段"
		}
	}
	return fields
}

/*
createLead 处理访客提交，并在一个数据库事务中保存幂等结果和留资记录。
  - w 写入提交状态或可操作的字段错误。
  - r 提供留资类型、表单正文与幂等键。
*/
func (s *Service) createLead(w http.ResponseWriter, r *http.Request) {
	kind := r.PathValue("type")
	section, known := leadSections[kind]
	if !known {
		api.Fail(w, r, http.StatusNotFound, "not_found", "未找到表单", nil)
		return
	}
	key := r.Header.Get("Idempotency-Key")
	if !idemKey.MatchString(key) {
		api.Fail(w, r, http.StatusBadRequest, "invalid_idempotency_key", "提交标识无效，请刷新后重试", nil)
		return
	}
	address, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		address = r.RemoteAddr
	}
	now := time.Now().UTC()
	if !s.allowLead(address, now) {
		w.Header().Set("Retry-After", "60")
		api.Fail(w, r, http.StatusTooManyRequests, "rate_limited", "提交过于频繁，请稍后重试", nil)
		return
	}
	var input leadInput
	r.Body = http.MaxBytesReader(w, r.Body, 32*1024)
	if err := api.Decode(w, r, &input); err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	if fields := normalizeLead(&input, kind); len(fields) > 0 {
		api.Fail(w, r, http.StatusUnprocessableEntity, "invalid_fields", "请检查表单中的字段", fields)
		return
	}
	s.saveLead(w, r, kind, section, key, input, now)
}

/*
saveLead 串行判定重复提交，再验证栏目可用性并创建留资。
  - w 写入提交结果。
  - r 提供请求上下文。
  - kind 与 section 分别为已识别的留资和栏目类型。
  - key 是浏览器分配给本次提交的唯一值。
  - input 是已规范化的表单。
  - now 是事务的参考时间。
*/
func (s *Service) saveLead(w http.ResponseWriter, r *http.Request, kind, section, key string, input leadInput, now time.Time) {
	ctx := r.Context()
	payload, _ := json.Marshal(input)
	fields, _ := json.Marshal(input.leadFields)
	keyHash := sha256.Sum256([]byte(key))
	requestHash := sha256.Sum256(payload)
	candidate := rand.Text()
	scope := "lead:" + kind
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		leadUnavailable(w, r)
		return
	}
	defer tx.Rollback()
	expiresAt := now.Add(24 * time.Hour)
	_, err = tx.ExecContext(ctx, `INSERT INTO idempotency_records (scope,key_hash,request_hash,result_id,expires_at)
		VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE scope = scope`, scope, keyHash[:], requestHash[:], candidate, expiresAt)
	if err != nil {
		leadUnavailable(w, r)
		return
	}
	var previousHash []byte
	var previousID string
	var expiry time.Time
	err = tx.QueryRowContext(ctx, `SELECT request_hash, result_id, expires_at FROM idempotency_records
		WHERE scope = ? AND key_hash = ? FOR UPDATE`, scope, keyHash[:]).Scan(&previousHash, &previousID, &expiry)
	if err != nil {
		leadUnavailable(w, r)
		return
	}
	if previousID != candidate && expiry.After(now) {
		if !bytes.Equal(previousHash, requestHash[:]) {
			api.Fail(w, r, http.StatusConflict, "idempotency_conflict", "提交标识已用于不同内容，请重新提交", nil)
			return
		}
		api.OK(w, r, http.StatusOK, map[string]string{"id": previousID, "status": "accepted"})
		return
	}
	if previousID != candidate {
		_, err = tx.ExecContext(ctx, `UPDATE idempotency_records SET request_hash=?,result_id=?,expires_at=?
			WHERE scope=? AND key_hash=?`, requestHash[:], candidate, expiresAt, scope, keyHash[:])
		if err != nil {
			leadUnavailable(w, r)
			return
		}
	}
	if !validateLeadTarget(w, r, tx, kind, section, &input) {
		return
	}
	var relatedID any
	if input.RelatedID != "" {
		relatedID = input.RelatedID
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO leads (id,type,locale,source_path,related_item_id,name,phone,email,payload,created_at)
		VALUES (?,?,?,?,?,?,?,?,?,?)`, candidate, kind, input.Locale, input.SourcePath, relatedID,
		input.Name, input.Phone, input.Email, fields, now)
	if err != nil || tx.Commit() != nil {
		leadUnavailable(w, r)
		return
	}
	api.OK(w, r, http.StatusCreated, map[string]string{"id": candidate, "status": "accepted"})
}

/*
validateLeadTarget 检查来源栏目、站点隐私设置和当前公开的关联内容。
  - w、r 是错误响应及请求上下文。
  - tx 是当前留资事务。
  - kind 和 section 指定表单类型及所属栏目。
  - input 提供语言、隐私确认和关联内容。

成功返回 true，并将关联内容调整为稳定数据库 ID。
*/
func validateLeadTarget(w http.ResponseWriter, r *http.Request, tx *sql.Tx, kind, section string, input *leadInput) bool {
	ctx := r.Context()
	open, err := cms.SectionOpen(ctx, tx, section, input.Locale)
	if err != nil {
		leadUnavailable(w, r)
		return false
	}
	if !open {
		api.Fail(w, r, http.StatusNotFound, "form_unavailable", "当前栏目已关闭或未启用", nil)
		return false
	}
	if _, err := cms.PublicContent(ctx, tx, "page", section, input.Locale); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			api.Fail(w, r, http.StatusNotFound, "form_unavailable", "当前语言下的表单页面已不可访问", nil)
			return false
		}
		leadUnavailable(w, r)
		return false
	}
	config, err := cms.PublicContent(ctx, tx, "site_config", "site", input.Locale)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		leadUnavailable(w, r)
		return false
	}
	if config != nil && (config.Payload.Fields["privacyText"] != "" || config.Payload.Fields["privacyUrl"] != "") && !input.PrivacyAccepted {
		api.Fail(w, r, http.StatusUnprocessableEntity, "invalid_fields", "请确认隐私说明", map[string]string{"privacyAccepted": "请确认隐私说明"})
		return false
	}
	if input.RelatedID == "" {
		return true
	}
	kinds := []string{"service", "product"}
	if kind == "application" {
		kinds = []string{"job"}
	}
	for _, relatedKind := range kinds {
		item, err := cms.PublicContent(ctx, tx, relatedKind, input.RelatedID, input.Locale)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			leadUnavailable(w, r)
			return false
		}
		if kind != "application" || item.Payload.Open {
			input.RelatedID = item.ID
			return true
		}
	}
	api.Fail(w, r, http.StatusUnprocessableEntity, "related_unavailable", "关联内容已不可申请或咨询", map[string]string{"relatedId": "请选择可用内容"})
	return false
}

/*
leadUnavailable 写入留资模块的通用故障响应，避免响应携带个人数据或数据库细节。
  - w 写入响应。
  - r 提供请求编号。
*/
func leadUnavailable(w http.ResponseWriter, r *http.Request) {
	api.Fail(w, r, http.StatusServiceUnavailable, "lead_unavailable", "留资服务暂时不可用，请稍后重试", nil)
}

/*
buildLeadFilter 解析列表与导出共用的类型、日期及关键词过滤条件。
  - r 提供路由的留资类型和查询参数。

返回只含固定 SQL 片段的过滤条件，非法参数返回说明。
*/
func buildLeadFilter(r *http.Request) (leadFilter, error) {
	query := r.URL.Query()
	filter := leadFilter{where: " WHERE type = ?", args: []any{r.PathValue("type")}}
	from, to := query.Get("from"), query.Get("to")
	var earliest, latest time.Time
	var err error
	if from != "" {
		earliest, err = time.Parse(time.RFC3339, from)
		if err != nil {
			return filter, errors.New("开始时间需要包含时区")
		}
		filter.where += " AND created_at >= ?"
		filter.args = append(filter.args, earliest.UTC())
	}
	if to != "" {
		latest, err = time.Parse(time.RFC3339, to)
		if err != nil || (!earliest.IsZero() && !latest.After(earliest)) {
			return filter, errors.New("结束时间需要包含时区且晚于开始时间")
		}
		filter.where += " AND created_at < ?"
		filter.args = append(filter.args, latest.UTC())
	}
	if search := strings.TrimSpace(query.Get("q")); search != "" {
		if utf8.RuneCountInString(search) > 200 {
			return filter, errors.New("查询关键词过长")
		}
		filter.where += " AND (LOCATE(LOWER(?), LOWER(name)) > 0 OR LOCATE(?, phone) > 0 OR LOCATE(LOWER(?), LOWER(email)) > 0)"
		filter.args = append(filter.args, search, search, search)
	}
	return filter, nil
}

/*
readLead 读取单行留资结果并反序列化预设专属字段。
  - scanner 可为数据库查询行或批量结果的一行。

返回完整的管理端留资数据和解析错误。
*/
func readLead(scanner interface{ Scan(...any) error }) (leadRecord, error) {
	var lead leadRecord
	var payload []byte
	err := scanner.Scan(&lead.ID, &lead.Type, &lead.Locale, &lead.SourcePath, &lead.RelatedID, &lead.Name,
		&lead.Phone, &lead.Email, &payload, &lead.CreatedAt)
	if err != nil {
		return lead, err
	}
	err = json.Unmarshal(payload, &lead.leadFields)
	lead.CreatedAt = lead.CreatedAt.UTC()
	return lead, err
}

/*
listLeads 查询当前管理员有权看到的单类留资列表及分页信息。
  - w 写入分页响应。
  - r 提供留资类型、条件及分页参数。
*/
func (s *Service) listLeads(w http.ResponseWriter, r *http.Request) {
	if leadSections[r.PathValue("type")] == "" {
		api.Fail(w, r, http.StatusNotFound, "not_found", "未找到留资类型", nil)
		return
	}
	filter, err := buildLeadFilter(r)
	if err != nil {
		api.Fail(w, r, http.StatusBadRequest, "invalid_filter", err.Error(), nil)
		return
	}
	page, pageSize, err := api.Pagination(r)
	if err != nil {
		api.RespondFailure(w, r, err)
		return
	}
	var total int
	if err := s.db.QueryRowContext(r.Context(), `SELECT COUNT(*) FROM leads`+filter.where, filter.args...).Scan(&total); err != nil {
		leadUnavailable(w, r)
		return
	}
	items, err := queryLeads(r.Context(), s.db, filter, pageSize, (page-1)*pageSize)
	if err != nil {
		leadUnavailable(w, r)
		return
	}
	api.OK(w, r, http.StatusOK, api.Page[leadRecord]{Items: items, Page: page, PageSize: pageSize, Total: total})
}

/*
queryLeads 返回同一筛选和顺序下的一段留资，供列表和导出复用。
  - ctx 控制查询生命周期。
  - db 是 MySQL 连接池。
  - filter 提供固定 SQL 过滤片段及参数值。
  - limit、offset 限定读取大小。

返回稳定排序结果和数据库错误。
*/
func queryLeads(ctx context.Context, db *sql.DB, filter leadFilter, limit, offset int) ([]leadRecord, error) {
	args := append(append([]any{}, filter.args...), limit, offset)
	rows, err := db.QueryContext(ctx, `SELECT `+leadColumns+` FROM leads`+filter.where+` ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]leadRecord, 0)
	for rows.Next() {
		item, err := readLead(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

/*
getLead 读取指定类型下的单条留资详情。
  - w 写入详情。
  - r 提供留资类型与记录 ID。
*/
func (s *Service) getLead(w http.ResponseWriter, r *http.Request) {
	item, err := readLead(s.db.QueryRowContext(r.Context(), `SELECT `+leadColumns+` FROM leads WHERE type=? AND id=?`, r.PathValue("type"), r.PathValue("id")))
	if errors.Is(err, sql.ErrNoRows) {
		api.Fail(w, r, http.StatusNotFound, "not_found", "未找到留资记录", nil)
		return
	}
	if err != nil {
		leadUnavailable(w, r)
		return
	}
	api.OK(w, r, http.StatusOK, item)
}
