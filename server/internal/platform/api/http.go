/*
Package api 提供 JSON 信封、请求上下文和 HTTP 业务错误。
*/
package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"
)

type contextKey uint8

const (
	requestKey contextKey = iota
	userKey
)

/*
Identity 是当前数据库账号的外部字段及服务端会话校验数据。
*/
type Identity struct {
	ID          string `json:"id"`
	Login       string `json:"login"`
	DisplayName string `json:"displayName"`
	Role        string `json:"role"`
	Enabled     bool   `json:"enabled"`
	CSRFToken   string `json:"-"`
}

/*
Error 描述可安全返回给调用方的业务错误。
*/
type Error struct {
	Status  int               `json:"-"`
	Code    string            `json:"code"`
	Message string            `json:"message"`
	Fields  map[string]string `json:"fields,omitempty"`
}

/*
Error 返回调用方可安全读取的业务错误文字。
*/
func (err *Error) Error() string {
	return err.Message
}

/*
WithRequestID 返回包含 HTTP 请求关联编号的请求。
  - r 是当前请求。
  - id 是服务端生成的编号。
*/
func WithRequestID(r *http.Request, id string) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), requestKey, id))
}

/*
RequestID 返回服务端给当前 HTTP 请求分配的编号。
  - r 为当前请求。
*/
func RequestID(r *http.Request) string {
	id, _ := r.Context().Value(requestKey).(string)
	return id
}

/*
WithUser 返回带认证账号上下文的请求。
  - r 为当前请求。
  - user 是当前启用账号的会话身份。
*/
func WithUser(r *http.Request, user Identity) *http.Request {
	return r.WithContext(context.WithValue(r.Context(), userKey, user))
}

/*
User 从已验证请求读取账号，未认证时返回空身份。
  - r 为当前请求。
*/
func User(r *http.Request) Identity {
	user, _ := r.Context().Value(userKey).(Identity)
	return user
}

/*
OK 将业务数据按统一 JSON 信封写入响应。
  - w 为响应写入器。
  - r 为当前请求。
  - status 为成功状态。
  - data 是允许返回给当前调用方的数据。
*/
func OK(w http.ResponseWriter, r *http.Request, status int, data any) {
	write(w, status, map[string]any{"data": data, "requestId": RequestID(r)})
}

/*
Fail 返回当前请求的安全错误消息。
  - w 为响应写入器。
  - r 为当前请求。
  - status 为 HTTP 失败状态。
  - code 为稳定的错误代码。
  - message 为可显示消息。
  - fields 为可选的字段错误。
*/
func Fail(w http.ResponseWriter, r *http.Request, status int, code, message string, fields map[string]string) {
	write(w, status, map[string]any{
		"error":     Error{Code: code, Message: message, Fields: fields},
		"requestId": RequestID(r),
	})
}

/*
RespondFailure 写入业务错误，数据库和意外错误只返回统一提示。
  - w 为响应写入器。
  - r 为当前请求。
  - err 为当前操作错误。
*/
func RespondFailure(w http.ResponseWriter, r *http.Request, err error) {
	var failure *Error
	if errors.As(err, &failure) {
		Fail(w, r, failure.Status, failure.Code, failure.Message, failure.Fields)
		return
	}
	Fail(w, r, http.StatusInternalServerError, "internal_error", "处理请求失败，请稍后重试。", nil)
}

/*
Decode 读取有大小上限的单一 JSON 对象并拒绝未知字段。
  - w 为响应写入器。
  - r 为当前请求。
  - out 是已知结构的目标指针。

返回校验错误或 nil。
*/
func Decode(w http.ResponseWriter, r *http.Request, out any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 1024*1024)
	decoder := json.NewDecoder(r.Body)
	var raw json.RawMessage
	if err := decoder.Decode(&raw); err != nil {
		var size *http.MaxBytesError
		if errors.As(err, &size) {
			return &Error{Status: http.StatusRequestEntityTooLarge, Code: "body_too_large", Message: "请求内容过大。"}
		}
		return &Error{Status: http.StatusBadRequest, Code: "invalid_json", Message: "请求 JSON 格式无效。"}
	}
	if len(raw) == 0 || raw[0] != '{' {
		return &Error{Status: http.StatusBadRequest, Code: "invalid_json", Message: "请求 JSON 必须为对象。"}
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		return &Error{Status: http.StatusBadRequest, Code: "invalid_json", Message: "请求只能包含一个 JSON 对象。"}
	}
	content := json.NewDecoder(bytes.NewReader(raw))
	content.DisallowUnknownFields()
	if err := content.Decode(out); err != nil {
		return &Error{Status: http.StatusBadRequest, Code: "invalid_json", Message: "请求 JSON 字段无效。"}
	}
	return nil
}

/*
Page 保存列表响应的分页元数据。
*/
type Page[T any] struct {
	Items    []T `json:"items"`
	Page     int `json:"page"`
	PageSize int `json:"pageSize"`
	Total    int `json:"total"`
}

/*
Pagination 读取有上限的页码及页大小。
  - r 为当前列表请求。

返回页码、页大小或可读的字段错误。
*/
func Pagination(r *http.Request) (int, int, error) {
	page, size := 1, 12
	for key, value := range map[string]*int{"page": &page, "pageSize": &size} {
		raw := r.URL.Query().Get(key)
		if raw == "" {
			continue
		}
		number, err := strconv.Atoi(raw)
		if err != nil || number < 1 || key == "pageSize" && number > 100 || key == "page" && number > 100000 {
			return 0, 0, &Error{Status: http.StatusBadRequest, Code: "invalid_pagination", Message: "分页参数超出范围。"}
		}
		*value = number
	}
	return page, size, nil
}

/*
write 编码统一 JSON 响应，业务数据禁止共享缓存。
  - w 为响应写入器。
  - status 为 HTTP 状态。
  - value 为要写入的 JSON 对象。
*/
func write(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

/*
EscapeSearch 转义 LIKE 查询中用户输入的通配符。
  - input 是要按字面匹配的文字。
*/
func EscapeSearch(input string) string {
	return strings.NewReplacer("!", "!!", "%", "!%", "_", "!_").Replace(input)
}
