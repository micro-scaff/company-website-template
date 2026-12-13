/*
本文件提供运行语言、默认语言及可扩展界面词典的校验。
*/
package cms

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"regexp"
	"slices"
	"sort"
	"strings"
	"unicode/utf8"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
	"github.com/micro-scaff/company-website-template/server/internal/platform/storage"
)

var dictionaryKey = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_-]{0,79}$`)

// Intl 使用 Unicode BCP 47 语言标识，排除过时写法和缺少主语言的私人标识。
const (
	unicodeLanguageID = `(?:[a-z]{2,3}|[a-z]{5,8})(?:-[a-z]{4})?(?:-(?:[a-z]{2}|[0-9]{3}))?(?:-(?:[a-z0-9]{5,8}|[0-9][a-z0-9]{3}))*`
	unicodeExtension  = `-u(?:-(?:[a-z0-9][a-z]|[a-z0-9]{3,8}))+`
	transformedField  = `-[a-z][0-9](?:-[a-z0-9]{3,8})+`
	transformedLocale = `-t(?:-` + unicodeLanguageID + `(?:` + transformedField + `)*|(?:` + transformedField + `)+)`
	otherExtension    = `-[0-9a-svwyz](?:-[a-z0-9]{2,8})+`
	privateExtension  = `-x(?:-[a-z0-9]{1,8})+`
)

var unicodeLocaleID = regexp.MustCompile(`^` + unicodeLanguageID +
	`(?:` + unicodeExtension + `|` + transformedLocale + `|` + otherExtension + `)*` +
	`(?:` + privateExtension + `)?$`)

/*
languageSet 读取默认语言和运行中可选择的语言。
  - ctx 控制数据库请求。
  - enabledOnly 指示是否只列出启用语言。
*/
func (service *Service) languageSet(ctx context.Context, enabledOnly bool) (LanguageSet, error) {
	result := LanguageSet{Languages: make([]Language, 0)}
	var selected sql.NullString
	if err := service.DB.QueryRowContext(ctx, "SELECT default_locale FROM site_runtime WHERE id=1").Scan(&selected); err != nil {
		return result, err
	}
	result.DefaultLocale = selected.String
	statement := "SELECT code,display_name,enabled,sort_order,direction FROM languages WHERE code<>'und'"
	if enabledOnly {
		statement += " AND enabled=TRUE"
	}
	rows, err := service.DB.QueryContext(ctx, statement+" ORDER BY sort_order,code")
	if err != nil {
		return result, err
	}
	defer rows.Close()
	for rows.Next() {
		var language Language
		if err := rows.Scan(&language.Code, &language.DisplayName, &language.Enabled, &language.SortOrder, &language.Direction); err != nil {
			return result, err
		}
		result.Languages = append(result.Languages, language)
	}
	return result, rows.Err()
}

/*
saveLanguage 创建或调整语言并保护站点默认语言。
  - ctx 控制数据库请求。
  - input 为后台提交的语言。
  - created 指示是否创建新语言。
  - actor 为操作者 ID。
  - requestID 为请求编号。

返回约束、事务或数据库错误。
*/
func (service *Service) saveLanguage(ctx context.Context, input Language, created bool, actor, requestID string) error {
	// 已入库但 Intl 无法解析的旧标识可停用，以保留语言内容和修复路径。
	if !validLanguageCode(input.Code) && (created || input.Enabled || !validLanguagePath(input.Code)) {
		return &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_language",
			Message: "语言标识无效或与预设路由冲突。", Fields: map[string]string{"code": "请输入可用的语言标识，如 fr 或 pt-BR。"}}
	}
	if strings.TrimSpace(input.DisplayName) == "" || utf8.RuneCountInString(input.DisplayName) > 80 ||
		(input.Direction != "ltr" && input.Direction != "rtl") {
		return &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_language", Message: "语言标识、名称或排版方向无效。"}
	}
	tx, err := service.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var currentDefault sql.NullString
	if err := tx.QueryRowContext(ctx, "SELECT default_locale FROM site_runtime WHERE id=1 FOR UPDATE").Scan(&currentDefault); err != nil {
		return err
	}
	if input.Code == currentDefault.String && !input.Enabled {
		return &api.Error{Status: http.StatusConflict, Code: "default_language", Message: "请先设置另一个启用语言为默认语言。"}
	}
	var storedCode string
	err = tx.QueryRowContext(ctx, "SELECT code FROM languages WHERE LOWER(code)=LOWER(?)", input.Code).Scan(&storedCode)
	if created && err == nil {
		return &api.Error{Status: http.StatusConflict, Code: "language_exists", Message: "该语言标识已存在。"}
	}
	if !created && (errors.Is(err, sql.ErrNoRows) || err == nil && storedCode != input.Code) {
		return sql.ErrNoRows
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if input.Enabled {
		if err := service.confirmLanguageReady(ctx, tx, input.Code); err != nil {
			return err
		}
	}
	if created {
		_, err = tx.ExecContext(ctx, "INSERT INTO languages (code,display_name,enabled,sort_order,direction) VALUES (?,?,?,?,?)",
			input.Code, input.DisplayName, input.Enabled, input.SortOrder, input.Direction)
	} else {
		_, err = tx.ExecContext(ctx, "UPDATE languages SET display_name=?,enabled=?,sort_order=?,direction=? WHERE code=?",
			input.DisplayName, input.Enabled, input.SortOrder, input.Direction, input.Code)
	}
	if err != nil {
		return err
	}
	if input.Enabled && !currentDefault.Valid {
		if _, err := tx.ExecContext(ctx, "UPDATE site_runtime SET default_locale=?,revision=revision+1 WHERE id=1", input.Code); err != nil {
			return err
		}
	}
	if err := storage.Audit(ctx, tx, actor, "language.save", "language", input.Code, requestID); err != nil {
		return err
	}
	return tx.Commit()
}

/*
validLanguageCode 核对 Intl 支持的 Unicode BCP 47 结构，并阻止占用项目保留路径。
@param code 后台提交的语言标识。
@returns 是否可作为公开语言的标识。
*/
func validLanguageCode(code string) bool {
	if !validLanguagePath(code) {
		return false
	}
	normalized := strings.ToLower(code)
	if !unicodeLocaleID.MatchString(normalized) {
		return false
	}
	subtags := strings.Split(normalized, "-")
	firstExtension := slices.IndexFunc(subtags, func(subtag string) bool { return len(subtag) == 1 })
	if firstExtension < 0 {
		return uniqueLocaleVariants(subtags)
	}
	if !uniqueLocaleVariants(subtags[:firstExtension]) {
		return false
	}

	seen := make(map[string]bool)
	for index := firstExtension; index < len(subtags); {
		singleton := subtags[index]
		if singleton == "x" {
			// 私人扩展之后的子标签不属于语言变体或其他扩展。
			return true
		}
		if seen[singleton] {
			return false
		}
		seen[singleton] = true

		end := index + 1
		for end < len(subtags) && len(subtags[end]) != 1 {
			end++
		}
		if singleton == "t" {
			transformed := subtags[index+1 : end]
			fieldStart := slices.IndexFunc(transformed, func(subtag string) bool {
				return len(subtag) == 2 && subtag[1] >= '0' && subtag[1] <= '9'
			})
			if fieldStart >= 0 {
				transformed = transformed[:fieldStart]
			}
			if !uniqueLocaleVariants(transformed) {
				return false
			}
		}
		index = end
	}
	return true
}

/*
uniqueLocaleVariants 检查主语言之后的变体是否重复。
@param subtags 已完成结构校验并转为小写的主语言、脚本、地区和变体。
@returns 变体没有重复时返回 true。未提供转换语言时也返回 true。
*/
func uniqueLocaleVariants(subtags []string) bool {
	if len(subtags) < 2 {
		return true
	}
	seen := make(map[string]bool)
	for _, subtag := range subtags[1:] {
		if len(subtag) < 4 || len(subtag) == 4 && subtag[0] >= 'a' {
			// 结构已校验。长度为四的脚本以字母起头，四位变体以数字起头。
			continue
		}
		if seen[subtag] {
			return false
		}
		seen[subtag] = true
	}
	return true
}

/*
validLanguagePath 核对语言标识是否适合作为单个 URL 路径段。
@param code 后台提交或已保存的语言标识。
@returns 满足路径约束且不占用预设入口时返回 true。
*/
func validLanguagePath(code string) bool {
	if len(code) > 35 || !localePattern.MatchString(code) {
		return false
	}
	normalized := strings.ToLower(code)
	reserved := []string{"und", "admin", "api", "media", "preview", "default", "template", "_next", "_vercel", "favicon.ico", "robots.txt", "sitemap.xml"}
	return !slices.Contains(sectionKeys, normalized) && !slices.Contains(reserved, normalized)
}

/*
setDefault 更新运行默认语言，多个并发切换由同一站点记录串行。
  - ctx 控制数据库请求。
  - locale 为启用的目标语言。
  - actor 为操作者账号 ID。
  - requestID 为请求关联编号。
*/
func (service *Service) setDefault(ctx context.Context, locale, actor, requestID string) error {
	if !validLanguageCode(locale) {
		return &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_language", Message: "默认语言标识无效或与预设路由冲突。"}
	}
	tx, err := service.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var current sql.NullString
	if err := tx.QueryRowContext(ctx, "SELECT default_locale FROM site_runtime WHERE id=1 FOR UPDATE").Scan(&current); err != nil {
		return err
	}
	enabled, err := languageEnabled(ctx, tx, locale)
	if err != nil {
		return err
	}
	if !enabled {
		return &api.Error{Status: http.StatusConflict, Code: "language_disabled", Message: "默认语言必须已启用。"}
	}
	if _, err := tx.ExecContext(ctx, "UPDATE site_runtime SET default_locale=?,revision=revision+1 WHERE id=1", locale); err != nil {
		return err
	}
	if err := storage.Audit(ctx, tx, actor, "language.default", "language", locale, requestID); err != nil {
		return err
	}
	return tx.Commit()
}

/*
confirmLanguageReady 确认访客启用语言前已经具备完整字典和可用首页。
  - ctx 控制数据库请求。
  - q 为当前读写事务。
  - locale 为待启用或当前启用的语言。
*/
func (service *Service) confirmLanguageReady(ctx context.Context, q storage.Queryer, locale string) error {
	home, err := readCurrent(ctx, q, "page", "home", locale)
	if errors.Is(err, sql.ErrNoRows) || err == nil && strings.TrimSpace(home.Payload.Title) == "" {
		return &api.Error{Status: http.StatusConflict, Code: "home_not_published", Message: "请先发布该语言的首页。"}
	}
	if err != nil {
		return err
	}
	dictionary, err := readCurrent(ctx, q, "ui_dictionary", "default", locale)
	if errors.Is(err, sql.ErrNoRows) {
		return &api.Error{Status: http.StatusConflict, Code: "dictionary_not_published", Message: "请先发布完整的界面字典。"}
	}
	if err != nil {
		return err
	}
	return service.validateDictionary(dictionary.Payload.Dictionary)
}

/*
validateDictionary 核对新语言具备官方模板所需的文字键。
  - raw 为后台保存的词典。

返回缺失词条的业务错误。
*/
func (service *Service) validateDictionary(raw map[string]any) error {
	normalized := normalizeDictionary(raw, nil)
	for _, key := range service.RequiredUIKeys {
		words := strings.Split(key, ".")
		var node any = normalized
		for _, word := range words {
			group, ok := node.(map[string]any)
			if !ok {
				node = nil
				break
			}
			node = group[word]
		}
		caption, valid := node.(string)
		if !valid || strings.TrimSpace(caption) == "" {
			return &api.Error{Status: http.StatusConflict, Code: "dictionary_incomplete", Message: "界面词典缺少必填词条。", Fields: map[string]string{"dictionary": key}}
		}
	}
	return nil
}

/*
normalizeDictionary 将扁平点分键和嵌套 JSON 统一为嵌套字符串映射。
  - raw 为后台提供的词典对象。
  - fields 用于记录可选的错误提示。

返回适用于 next-intl 的字典对象。
*/
func normalizeDictionary(raw map[string]any, fields map[string]string) map[string]any {
	result := make(map[string]any)
	flat := make(map[string]string)
	valid := flattenDictionary(raw, "", flat, 0)
	paths := make([]string, 0, len(flat))
	for path := range flat {
		paths = append(paths, path)
	}
	sort.Strings(paths)
	for _, path := range paths {
		parts := strings.Split(path, ".")
		node := result
		for index, part := range parts {
			if index == len(parts)-1 {
				if node[part] != nil {
					valid = false
				} else {
					node[part] = flat[path]
				}
				break
			}
			child, ok := node[part].(map[string]any)
			if node[part] != nil && !ok {
				valid = false
				break
			}
			if child == nil {
				child = make(map[string]any)
				node[part] = child
			}
			node = child
		}
	}
	if !valid && fields != nil {
		fields["dictionary"] = "词典需要使用有效文字键和字符串，且不可重复。"
	}
	return result
}

/*
flattenDictionary 提取词典路径及字符串，保护键深度和数量上限。
  - raw 为当前词典层。
  - prefix 为父级路径。
  - flat 为叶子路径累加器。
  - depth 为当前层的深度。
*/
func flattenDictionary(raw map[string]any, prefix string, flat map[string]string, depth int) bool {
	if depth > 8 || len(raw) > 1000 {
		return false
	}
	valid := true
	for name, item := range raw {
		path := name
		if prefix != "" {
			path = prefix + "." + name
		}
		words := strings.Split(path, ".")
		if len(words) > 8 {
			return false
		}
		for _, word := range words {
			if !dictionaryKey.MatchString(word) {
				return false
			}
		}
		switch value := item.(type) {
		case map[string]any:
			valid = flattenDictionary(value, path, flat, depth+1) && valid
		case string:
			if _, exists := flat[path]; exists || len(flat) >= 2000 || utf8.RuneCountInString(value) > 1500 {
				return false
			}
			flat[path] = value
		default:
			valid = false
		}
	}
	return valid
}
