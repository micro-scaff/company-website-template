/*
Package cms 管理语言、内容草稿、发布快照及其公开可见性。
*/
package cms

import (
	"database/sql"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
)

const globalLocale = "und"

var (
	localePattern = regexp.MustCompile(`^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$`)
	keyPattern    = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,79}$`)
	colorPattern  = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
	bodyImage     = regexp.MustCompile(`^[\t ]*!\[[^\]\r\n]{0,300}\]\(/media/([A-Z2-7]{26})\)[\t ]*$`)
	contentKinds  = []string{"service", "product", "article", "job", "page", "category", "site_config", "ui_dictionary"}
	sectionKeys   = []string{"home", "services", "products", "about", "news", "contact", "partners", "careers"}
	pageKeys      = []string{"home", "about", "contact", "partners", "careers"}
	kindSections  = map[string]string{"service": "services", "product": "products", "article": "news", "job": "careers", "category": "news"}
)

var fieldRules = map[string]string{
	"companyName": "site_config", "logoId": "site_config", "faviconId": "site_config", "primaryColor": "site_config",
	"email": "site_config", "phone": "site_config", "address": "site_config", "copyright": "site_config", "filing": "site_config",
	"email2": "site_config", "phone2": "site_config", "address2": "site_config",
	"email3": "site_config", "phone3": "site_config", "address3": "site_config",
	"privacyText": "site_config", "privacyUrl": "site_config", "contacts": "site_config", "wechatId": "site_config", "contactQrId": "site_config",
	"positioning": "service", "scope": "service product", "serviceScope": "service product", "standards": "service product",
	"serviceStandard": "service product", "audience": "service product", "targetAudience": "service product", "value": "service",
	"process": "service product", "processSteps": "service product", "cooperation": "service page", "consultationLabel": "service product page",
	"price": "product", "currency": "product", "priceMode": "product", "priceUnit": "product", "showPrice": "product", "showSla": "product",
	"sla": "product", "deliverables": "product", "notes": "product job", "publishedDate": "article", "author": "article",
	"location": "job", "department": "job", "employmentType": "job", "requirements": "job", "responsibilities": "job",
	"applyInstructions": "job page", "salary": "job", "mission": "page", "vision": "page", "culture": "page",
	"advantages": "page", "description": "page", "formDescription": "page", "submissionInstructions": "page job",
	"strengths": "page", "emailLabel": "site_config", "phoneLabel": "site_config", "addressLabel": "site_config",
}

/*
Service 提供 CMS 数据服务及对外接口注册。
*/
type Service struct {
	DB             *sql.DB
	RequiredUIKeys []string
}

/*
Language 描述一个可管理的 BCP 47 语言和展示选项。
*/
type Language struct {
	Code        string `json:"code"`
	DisplayName string `json:"displayName"`
	Enabled     bool   `json:"enabled"`
	SortOrder   int    `json:"sortOrder"`
	Direction   string `json:"direction"`
}

/*
LanguageSet 包含默认语言与按显示顺序排列的语言。
*/
type LanguageSet struct {
	DefaultLocale string     `json:"defaultLocale"`
	Languages     []Language `json:"languages"`
}

/*
Navigation 描述预设栏目开关和本地化导航链接。
*/
type Navigation struct {
	Key       string `json:"key"`
	Label     string `json:"label"`
	Href      string `json:"href"`
	Target    string `json:"target"`
	Enabled   bool   `json:"enabled"`
	SortOrder int    `json:"sortOrder"`
}

/*
ModuleItem 描述首页或详情模块中的卡片、步骤或关联内容。
*/
type ModuleItem struct {
	Title     string `json:"title"`
	Body      string `json:"body"`
	AssetID   string `json:"assetId"`
	Href      string `json:"href"`
	ContentID string `json:"contentId"`
}

/*
Module 描述可排序、可关闭的受控内容模块。
*/
type Module struct {
	ID            string       `json:"id"`
	Type          string       `json:"type"`
	Title         string       `json:"title"`
	Body          string       `json:"body"`
	AssetID       string       `json:"assetId"`
	MobileAssetID string       `json:"mobileAssetId"`
	LinkLabel     string       `json:"linkLabel"`
	Href          string       `json:"href"`
	SortOrder     int          `json:"sortOrder"`
	Enabled       bool         `json:"enabled"`
	Items         []ModuleItem `json:"items"`
}

/*
Contact 描述按语言维护的办公地点或联络方式，顺序由其在列表中的位置决定。
*/
type Contact struct {
	Name    string `json:"name,omitempty"`
	Region  string `json:"region,omitempty"`
	Phone   string `json:"phone,omitempty"`
	Email   string `json:"email,omitempty"`
	Address string `json:"address,omitempty"`
	MapURL  string `json:"mapUrl,omitempty"`
	QRID    string `json:"qrId,omitempty"`
}

/*
Payload 是按内容类型校验和发布的编辑数据。正文使用受限文本标记。
*/
type Payload struct {
	Title          string            `json:"title"`
	Summary        string            `json:"summary"`
	Body           string            `json:"body"`
	SEOTitle       string            `json:"seoTitle"`
	SEODescription string            `json:"seoDescription"`
	SortOrder      int               `json:"sortOrder"`
	CoverID        string            `json:"coverId"`
	CoverAlt       string            `json:"coverAlt"`
	CategoryID     string            `json:"categoryId"`
	Open           bool              `json:"open"`
	Fields         map[string]string `json:"fields"`
	Contacts       []Contact         `json:"contacts,omitempty"`
	Modules        []Module          `json:"modules"`
	Navigation     []Navigation      `json:"navigation"`
	Dictionary     map[string]any    `json:"dictionary"`
}

/*
Content 是访客可访问的当前发布记录。
*/
type Content struct {
	ID               string    `json:"id"`
	Kind             string    `json:"kind"`
	Key              string    `json:"key"`
	Locale           string    `json:"locale"`
	Payload          Payload   `json:"payload"`
	AvailableLocales []string  `json:"availableLocales"`
	PublishedAt      time.Time `json:"publishedAt"`
}

/*
Publication 是后台可查看的不可变发布版本。
*/
type Publication struct {
	ID            string    `json:"id"`
	DraftRevision int       `json:"draftRevision"`
	Payload       Payload   `json:"payload"`
	PublishedAt   time.Time `json:"publishedAt"`
}

/*
Draft 返回指定语言草稿及当前生效发布数据。
*/
type Draft struct {
	ID          string       `json:"id"`
	Kind        string       `json:"kind"`
	Key         string       `json:"key"`
	Locale      string       `json:"locale"`
	Revision    int          `json:"revision"`
	Status      string       `json:"status"`
	Payload     Payload      `json:"payload"`
	Publication *Publication `json:"publication,omitempty"`
}

/*
Entry 提供后台内容行的状态、当前标题和更新时间。
*/
type Entry struct {
	ID        string    `json:"id"`
	Kind      string    `json:"kind"`
	Key       string    `json:"key"`
	Locale    string    `json:"locale"`
	Status    string    `json:"status"`
	UpdatedAt time.Time `json:"updatedAt"`
	Title     string    `json:"title"`
}

/*
validKind 校验内容类型受已知枚举约束。
  - kind 为内容类型。
*/
func validKind(kind string) bool {
	return slices.Contains(contentKinds, kind)
}

/*
validKey 判断固定键是否匹配内容类型。
  - kind 为内容类型。
  - key 为可选稳定键。
*/
func validKey(kind, key string) bool {
	switch kind {
	case "page":
		return slices.Contains(pageKeys, key)
	case "site_config":
		return key == "global" || key == "site"
	case "ui_dictionary":
		return key == "default"
	default:
		return key == "" || keyPattern.MatchString(key)
	}
}

/*
validLink 检查站内绝对路径、站内锚点或普通 HTTP(S) 外链。
  - raw 为待校验链接。

返回链接是否可以安全展示为可点击地址。
*/
func validLink(raw string) bool {
	if raw == "" {
		return true
	}
	if strings.Contains(raw, "\\") || strings.IndexFunc(raw, func(r rune) bool {
		return unicode.IsControl(r) || unicode.IsSpace(r)
	}) >= 0 {
		return false
	}
	link, err := url.Parse(raw)
	if err != nil || link.User != nil || link.Opaque != "" {
		return false
	}
	if link.IsAbs() {
		return (link.Scheme == "https" || link.Scheme == "http") && link.Hostname() != ""
	}
	return link.Host == "" && ((strings.HasPrefix(raw, "/") && !strings.HasPrefix(raw, "//")) || strings.HasPrefix(raw, "#"))
}

/*
validatePayload 核对字段边界、配置类型及发布所需字段。
  - kind 为内容类型。
  - key 为内容固定键。
  - payload 为提交数据。
  - publishing 指示是否要求发布必填字段。

返回带字段位置的校验错误或 nil。
*/
func validatePayload(kind, key string, payload Payload, publishing bool) error {
	fields := make(map[string]string)
	if len(payload.Modules) > 40 || len(payload.Navigation) > len(sectionKeys) || len(payload.Fields) > 50 {
		return &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_payload", Message: "配置项数量超出范围。"}
	}
	if utf8.RuneCountInString(payload.Title) > 160 || publishing && strings.TrimSpace(payload.Title) == "" && kind != "site_config" && kind != "ui_dictionary" {
		fields["title"] = "请填写标题并保持在 160 字符以内。"
	}
	if utf8.RuneCountInString(payload.Body) > 30000 {
		fields["body"] = "正文最多 30000 字符。"
	}
	for _, field := range []struct {
		name  string
		value string
		limit int
	}{
		{"summary", payload.Summary, 600},
		{"seoTitle", payload.SEOTitle, 160},
		{"seoDescription", payload.SEODescription, 350},
		{"coverAlt", payload.CoverAlt, 300},
	} {
		if utf8.RuneCountInString(field.value) > field.limit {
			fields[field.name] = fmt.Sprintf("此字段最多 %d 字符。", field.limit)
		}
	}
	if payload.CategoryID != "" && kind != "article" && kind != "product" {
		fields["categoryId"] = "该内容类型不支持分类。"
	}
	for name, value := range payload.Fields {
		if !slices.Contains(strings.Fields(fieldRules[name]), kind) || utf8.RuneCountInString(value) > 5000 {
			fields["fields."+name] = "字段类型或长度不受支持。"
		}
	}
	if kind == "site_config" && key == "site" && publishing && strings.TrimSpace(payload.Fields["companyName"]) == "" && payload.Title == "" {
		fields["fields.companyName"] = "请填写企业名称。"
	}
	if value := payload.Fields["primaryColor"]; value != "" && !colorPattern.MatchString(value) {
		fields["fields.primaryColor"] = "请输入 # 开头的六位颜色。"
	}
	if !validLink(payload.Fields["privacyUrl"]) {
		fields["fields.privacyUrl"] = "隐私说明链接须为站内地址或 HTTP(S) 外链。"
	}
	if len(payload.Contacts) > 20 || len(payload.Contacts) > 0 && (kind != "site_config" || key != "site") {
		fields["contacts"] = "每种语言的品牌配置最多支持 20 条联系方式。"
	} else {
		for index, contact := range payload.Contacts {
			validateContact(contact, index, fields)
		}
	}
	if date := payload.Fields["publishedDate"]; date != "" {
		if _, err := time.Parse(time.DateOnly, date); err != nil {
			fields["fields.publishedDate"] = "展示日期须使用 YYYY-MM-DD 格式。"
		}
	}
	navigationSeen := make(map[string]bool)
	for _, navigation := range payload.Navigation {
		if kind != "site_config" || !slices.Contains(sectionKeys, navigation.Key) || navigationSeen[navigation.Key] ||
			!validLink(navigation.Href) || utf8.RuneCountInString(navigation.Label) > 80 ||
			navigation.Target != "" && navigation.Target != "_blank" && navigation.Target != "_self" {
			fields["navigation"] = "导航栏目、文字、打开方式或链接无效。"
		}
		navigationSeen[navigation.Key] = true
	}
	if kind == "site_config" && key == "global" && publishing {
		for _, section := range sectionKeys {
			if !navigationSeen[section] {
				fields["navigation"] = "共用栏目配置需包含八个预设栏目。"
			}
		}
		for _, navigation := range payload.Navigation {
			if navigation.Key == "home" && !navigation.Enabled {
				fields["navigation"] = "首页必须保持启用。"
			}
		}
	}
	allowedModules := []string{"banner", "services", "positioning", "process", "advantages", "cooperation", "consultation", "intro",
		"mission", "strengths", "culture", "locations", "contact", "steps", "text", "cards", "gallery", "image", "overview"}
	seen := make(map[string]bool)
	for _, module := range payload.Modules {
		if !keyPattern.MatchString(module.ID) || seen[module.ID] || !slices.Contains(allowedModules, module.Type) ||
			!validLink(module.Href) || (module.Href == "") != (module.LinkLabel == "") || len(module.Items) > 40 ||
			utf8.RuneCountInString(module.Title) > 160 || utf8.RuneCountInString(module.Body) > 5000 {
			fields["modules"] = "模块标识、模板类型、链接或条目范围无效。"
		}
		seen[module.ID] = true
		for _, item := range module.Items {
			if !validLink(item.Href) || utf8.RuneCountInString(item.Title) > 160 || utf8.RuneCountInString(item.Body) > 5000 {
				fields["modules"] = "模块条目的链接或内容范围无效。"
			}
		}
	}
	if payload.Dictionary != nil && kind != "ui_dictionary" {
		fields["dictionary"] = "界面词典必须独立维护。"
	}
	if kind == "ui_dictionary" {
		normalizeDictionary(payload.Dictionary, fields)
	}
	if len(fields) != 0 {
		return &api.Error{Status: http.StatusUnprocessableEntity, Code: "invalid_payload", Message: "请检查内容字段。", Fields: fields}
	}
	return nil
}

/*
validateContact 检查联系方式字段长度及地址跳转目标。
  - contact 为当前联系信息。
  - index 为联系方式在草稿数组中的位置。
  - fields 收集按字段路径定位的错误。
*/
func validateContact(contact Contact, index int, fields map[string]string) {
	prefix := fmt.Sprintf("contacts.%d.", index)
	for _, field := range []struct {
		name  string
		value string
		limit int
	}{
		{"name", contact.Name, 120},
		{"region", contact.Region, 100},
		{"phone", contact.Phone, 80},
		{"email", contact.Email, 254},
		{"address", contact.Address, 300},
		{"mapUrl", contact.MapURL, 1000},
	} {
		if utf8.RuneCountInString(field.value) > field.limit {
			fields[prefix+field.name] = fmt.Sprintf("此字段最多 %d 字符。", field.limit)
		}
	}
	if !validLink(contact.MapURL) || strings.HasPrefix(contact.MapURL, "#") {
		fields[prefix+"mapUrl"] = "地址链接须为站内地址或 HTTP(S) 外链。"
	}
	if contact.MapURL != "" && strings.TrimSpace(contact.Address) == "" {
		fields[prefix+"address"] = "设置地址链接时，请填写办公地址。"
	}
}
