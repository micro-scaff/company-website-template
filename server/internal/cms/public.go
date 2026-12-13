/*
本文件集中判断公开内容、栏目及媒体的当前有效可见性。
*/
package cms

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/url"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
	"github.com/micro-scaff/company-website-template/server/internal/platform/storage"
)

const currentJoin = ` FROM content_items i JOIN publication_heads h ON h.item_id=i.id
	JOIN content_publications p ON p.id=h.publication_id AND p.item_id=i.id AND p.locale=h.locale `
const currentFields = `i.id,i.kind,COALESCE(i.stable_key,''),p.locale,p.snapshot,p.published_at`

/*
readCurrent 查询当前可见的生效快照。运行语言与栏目规则由公开入口负责。
  - ctx 控制数据库请求。
  - q 为数据库连接池或当前事务。
  - kind 为内容类型。
  - id 可为稳定 ID 或固定键。
  - locale 为目标语言。

返回快照或 sql.ErrNoRows。
*/
func readCurrent(ctx context.Context, q storage.Queryer, kind, id, locale string) (*Content, error) {
	query := "SELECT " + currentFields + currentJoin +
		"WHERE i.kind=? AND (i.id=? OR i.stable_key=?) AND h.locale=? AND h.visibility=TRUE AND i.deleted_at IS NULL"
	return scanContent(q.QueryRowContext(ctx, query, kind, id, id, locale))
}

/*
scanContent 解码一条已发布内容及其快照。
  - row 为可扫描的结果。

返回内容或数据库及 JSON 解码错误。
*/
func scanContent(row interface{ Scan(...any) error }) (*Content, error) {
	item := &Content{AvailableLocales: make([]string, 0)}
	var snapshot []byte
	err := row.Scan(&item.ID, &item.Kind, &item.Key, &item.Locale, &snapshot, &item.PublishedAt)
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(snapshot, &item.Payload); err != nil {
		return nil, err
	}
	return item, nil
}

/*
sectionFor 返回控制内容公开访问的栏目 key。
  - kind 为内容类型。
  - key 为固定内容键。

返回空字符串表示站点配置类内容不对应单一栏目。
*/
func sectionFor(kind, key string) string {
	if kind == "page" {
		return key
	}
	return kindSections[kind]
}

/*
SectionOpen 校验语言启用状态及当前共用栏目开关。
  - ctx 控制数据库请求。
  - q 为 MySQL 连接池或事务。
  - key 为预设栏目。
  - locale 为当前语言。

返回公开可见性和数据库错误。
*/
func SectionOpen(ctx context.Context, q storage.Queryer, key, locale string) (bool, error) {
	if !slices.Contains(sectionKeys, key) {
		return false, nil
	}
	enabled, err := languageEnabled(ctx, q, locale)
	if err != nil || !enabled {
		return false, err
	}
	return sectionConfigured(ctx, q, key)
}

/*
languageEnabled 检查访客可使用的语言状态。
  - ctx 控制数据库请求。
  - q 为数据库连接池或事务。
  - locale 是待确认语言。
*/
func languageEnabled(ctx context.Context, q storage.Queryer, locale string) (bool, error) {
	if locale == globalLocale || locale == "" {
		return false, nil
	}
	var enabled bool
	err := q.QueryRowContext(ctx, "SELECT enabled FROM languages WHERE code=?", locale).Scan(&enabled)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return enabled, err
}

/*
sectionConfigured 读取已发布的站点级栏目开关。首次配置前预设栏目可用。
  - ctx 控制数据库请求。
  - q 为数据库连接或事务。
  - key 为栏目 key。
*/
func sectionConfigured(ctx context.Context, q storage.Queryer, key string) (bool, error) {
	global, err := readCurrent(ctx, q, "site_config", "global", globalLocale)
	if errors.Is(err, sql.ErrNoRows) {
		return true, nil
	}
	if err != nil {
		return false, err
	}
	for _, navigation := range global.Payload.Navigation {
		if navigation.Key == key {
			return navigation.Enabled, nil
		}
	}
	return false, nil
}

/*
PublicContent 返回指定语言的当前生效版本，拒绝关闭栏目、停用语言与历史快照。
  - ctx 控制数据库请求。
  - q 为数据库连接池或当前事务。
  - kind 为已知内容类型。
  - id 为内容稳定 ID 或固定键。
  - locale 为当前语言。

返回当前发布内容或 sql.ErrNoRows。
*/
func PublicContent(ctx context.Context, q storage.Queryer, kind, id, locale string) (*Content, error) {
	enabled, err := languageEnabled(ctx, q, locale)
	if err != nil {
		return nil, err
	}
	if !enabled || !validKind(kind) {
		return nil, sql.ErrNoRows
	}
	item, err := readCurrent(ctx, q, kind, id, locale)
	if err != nil {
		return nil, err
	}
	section := sectionFor(item.Kind, item.Key)
	if section != "" {
		open, err := sectionConfigured(ctx, q, section)
		if err != nil {
			return nil, err
		}
		if !open {
			return nil, sql.ErrNoRows
		}
	}
	item.AvailableLocales, err = availableLocales(ctx, q, item.ID)
	if err != nil {
		return nil, err
	}
	item.Payload, err = projectPayload(ctx, q, item)
	if err != nil {
		return nil, err
	}
	return item, nil
}

/*
availableLocales 返回同一内容稳定标识具备有效发布记录的启用语言。
  - ctx 控制数据库请求。
  - q 为数据库连接或事务。
  - id 为稳定内容 ID。
*/
func availableLocales(ctx context.Context, q storage.Queryer, id string) ([]string, error) {
	rows, err := q.QueryContext(ctx, `SELECT l.code FROM publication_heads h JOIN languages l ON l.code=h.locale
		WHERE h.item_id=? AND h.visibility=TRUE AND l.enabled=TRUE AND l.code<>'und' ORDER BY l.sort_order,l.code`, id)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	locales := make([]string, 0)
	for rows.Next() {
		var code string
		if err := rows.Scan(&code); err != nil {
			return nil, err
		}
		locales = append(locales, code)
	}
	return locales, rows.Err()
}

/*
projectPayload 应用全局首页顺序和开关，过滤关闭栏目及无效关联。
  - ctx 控制数据库请求。
  - q 为数据库连接池或事务。
  - item 为一个生效发布快照。

返回裁剪后的副本与校验查询错误。
*/
func projectPayload(ctx context.Context, q storage.Queryer, item *Content) (Payload, error) {
	payload := item.Payload
	if len(payload.Modules) == 0 {
		payload.Modules = make([]Module, 0)
		return payload, nil
	}
	usingHomeOverrides := item.Kind == "page" && item.Key == "home"
	global, err := readCurrent(ctx, q, "site_config", "global", globalLocale)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return Payload{}, err
	}
	base := defaultNavigation()
	overrides := make(map[string]Module)
	if global != nil {
		base = global.Payload.Navigation
		if usingHomeOverrides {
			for _, module := range global.Payload.Modules {
				overrides[module.ID] = module
			}
		}
	}
	activeSections, err := publishedSections(ctx, q, item.Locale, base)
	if err != nil {
		return Payload{}, err
	}
	payload.Modules = projectModules(payload.Modules, overrides, activeSections)
	for index := range payload.Modules {
		module := &payload.Modules[index]
		items := make([]ModuleItem, 0, len(module.Items))
		for _, entry := range module.Items {
			if !linkAvailable(entry.Href, activeSections) {
				continue
			}
			if entry.ContentID != "" {
				var kind, key string
				err := q.QueryRowContext(ctx, `SELECT i.kind,COALESCE(i.stable_key,'') FROM content_items i
					JOIN publication_heads h ON h.item_id=i.id WHERE i.id=? AND h.locale=?
					AND h.visibility=TRUE AND i.deleted_at IS NULL`, entry.ContentID, item.Locale).Scan(&kind, &key)
				if errors.Is(err, sql.ErrNoRows) || err == nil && !navigationEnabled(base, sectionFor(kind, key)) {
					continue
				}
				if err != nil {
					return Payload{}, err
				}
			}
			items = append(items, entry)
		}
		module.Items = items
	}
	return payload, nil
}

/*
projectModules 保留当前有效模块并叠加全局模块的顺序和开关。
  - modules 为语言级模块。
  - overrides 为全局控制的模块。
  - sections 为已配置的栏目可见性。
*/
func projectModules(modules []Module, overrides map[string]Module, sections map[string]bool) []Module {
	enabledModules := make([]Module, 0, len(modules))
	moduleSections := map[string]string{"services": "services", "cooperation": "partners", "consultation": "contact"}
	for _, module := range modules {
		if global, ok := overrides[module.ID]; ok {
			module.Enabled = global.Enabled
			module.SortOrder = global.SortOrder
		}
		if !module.Enabled {
			continue
		}
		if section := moduleSections[module.Type]; section != "" && !sections[section] {
			continue
		}
		if !linkAvailable(module.Href, sections) {
			module.Href = ""
			module.LinkLabel = ""
		}
		enabledModules = append(enabledModules, module)
	}
	sort.SliceStable(enabledModules, func(i, j int) bool {
		return enabledModules[i].SortOrder < enabledModules[j].SortOrder
	})
	return enabledModules
}

/*
linkAvailable 拒绝指向已关闭预设栏目的站内链接。
  - href 为经过验证的站内或外部链接。
  - sections 为已配置的栏目可见性。
*/
func linkAvailable(href string, sections map[string]bool) bool {
	if !strings.HasPrefix(href, "/") {
		return true
	}
	link, err := url.Parse(href)
	if err != nil {
		return false
	}
	parts := strings.Split(strings.TrimPrefix(link.Path, "/"), "/")
	if enabled, known := sections[parts[0]]; known {
		return enabled
	}
	if len(parts) > 1 && localePattern.MatchString(parts[0]) {
		if enabled, known := sections[parts[1]]; known {
			return enabled
		}
	}
	return true
}

/*
navigationEnabled 核对内容所属栏目的全局开关。固定页下架不代替全局关闭。
  - entries 为全局导航配置或预设初始值。
  - key 为内容所属栏目。

返回栏目是否已启用。
*/
func navigationEnabled(entries []Navigation, key string) bool {
	for _, entry := range entries {
		if entry.Key == key {
			return entry.Enabled
		}
	}
	return false
}

/*
publishedSections 组合全局开关和当前语言固定页的发布状态。
  - ctx 控制数据库访问。
  - q 为数据库连接池或事务。
  - locale 为当前语言。
  - entries 为全局导航配置或预设初始值。

返回每个站内栏目入口是否可访问。
*/
func publishedSections(ctx context.Context, q storage.Queryer, locale string, entries []Navigation) (map[string]bool, error) {
	rows, err := q.QueryContext(ctx, `SELECT i.stable_key FROM content_items i
		JOIN publication_heads h ON h.item_id=i.id
		WHERE i.kind='page' AND h.locale=? AND h.visibility=TRUE AND i.deleted_at IS NULL`, locale)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	available := make(map[string]bool, len(sectionKeys))
	for _, key := range sectionKeys {
		available[key] = navigationEnabled(entries, key) && !slices.Contains(pageKeys, key)
	}
	for rows.Next() {
		var key string
		if err := rows.Scan(&key); err != nil {
			return nil, err
		}
		if slices.Contains(pageKeys, key) {
			available[key] = navigationEnabled(entries, key)
		}
	}
	return available, rows.Err()
}

/*
MediaPublic 核对媒体是否属于一个仍然开放的公开发布版本。
  - ctx 控制数据库请求。
  - q 为数据库连接池或当前事务。
  - id 为上传资源标识。

历史、草稿、停用语言及关闭栏目中的引用不会单独放行。
*/
func MediaPublic(ctx context.Context, q storage.Queryer, id string) (bool, error) {
	rows, err := q.QueryContext(ctx, "SELECT "+currentFields+currentJoin+`
		JOIN publication_media_refs m ON m.publication_id=p.id
		JOIN languages l ON l.code=p.locale
		WHERE m.asset_id=? AND h.visibility=TRUE AND i.deleted_at IS NULL
		AND (l.enabled=TRUE OR (l.code='und' AND i.kind='site_config' AND i.stable_key='global'))`, id)
	if err != nil {
		return false, err
	}
	var items []*Content
	for rows.Next() {
		item, err := scanContent(rows)
		if err != nil {
			rows.Close()
			return false, err
		}
		items = append(items, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return false, err
	}
	for _, item := range items {
		visible, err := projectPayload(ctx, q, item)
		if err != nil {
			return false, err
		}
		activeAssets := payloadAssets(visible)
		if !slices.Contains(activeAssets, id) {
			continue
		}
		if item.Locale == globalLocale {
			var anyEnabled bool
			err := q.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM languages WHERE enabled=TRUE AND code<>'und')").Scan(&anyEnabled)
			if err != nil || anyEnabled {
				return anyEnabled, err
			}
			continue
		}
		section := sectionFor(item.Kind, item.Key)
		if section == "" {
			return true, nil
		}
		open, err := sectionConfigured(ctx, q, section)
		if err != nil || open {
			return open, err
		}
	}
	return false, nil
}

/*
publicList 从生效快照分页读取已公开的内容。
  - ctx 控制数据库请求。
  - kind 为列表内容类型。
  - locale 为目标语言。
  - category 为可选分类 ID。
  - page 为页码。
  - size 为页大小。
*/
func (service *Service) publicList(ctx context.Context, kind, locale, category string, page, size int) (api.Page[Content], error) {
	result := api.Page[Content]{Page: page, PageSize: size, Items: make([]Content, 0)}
	open, err := SectionOpen(ctx, service.DB, kindSections[kind], locale)
	if err != nil {
		return result, err
	}
	if !open {
		return result, sql.ErrNoRows
	}
	where := "WHERE i.kind=? AND h.locale=? AND h.visibility=TRUE AND i.deleted_at IS NULL"
	args := []any{kind, locale}
	if kind == "job" {
		where += " AND p.is_open=TRUE"
	}
	if category != "" {
		where += " AND p.category_id=?"
		args = append(args, category)
	}
	if err := service.DB.QueryRowContext(ctx, "SELECT COUNT(*)"+currentJoin+where, args...).Scan(&result.Total); err != nil {
		return result, err
	}
	order := " ORDER BY p.sort_order,p.published_at DESC,i.id"
	if kind == "article" {
		order = ` ORDER BY p.sort_order,COALESCE(NULLIF(JSON_UNQUOTE(JSON_EXTRACT(p.snapshot,'$.fields.publishedDate')),''),CAST(p.published_at AS CHAR)) DESC,i.id`
	}
	args = append(args, size, (page-1)*size)
	rows, err := service.DB.QueryContext(ctx, "SELECT "+currentFields+currentJoin+where+order+" LIMIT ? OFFSET ?", args...)
	if err != nil {
		return result, err
	}
	for rows.Next() {
		item, err := scanContent(rows)
		if err != nil {
			rows.Close()
			return result, err
		}
		result.Items = append(result.Items, *item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return result, err
	}
	for index := range result.Items {
		locales, err := availableLocales(ctx, service.DB, result.Items[index].ID)
		if err != nil {
			return result, err
		}
		result.Items[index].AvailableLocales = locales
		visible, err := projectPayload(ctx, service.DB, &result.Items[index])
		if err != nil {
			return result, err
		}
		result.Items[index].Payload = visible
	}
	return result, nil
}

/*
siteData 组合语言级品牌、字典与首页配置，应用全局导航开关。
  - ctx 控制数据库请求。
  - locale 是访客语言。
*/
func (service *Service) siteData(ctx context.Context, locale string) (map[string]any, error) {
	home, err := PublicContent(ctx, service.DB, "page", "home", locale)
	if err != nil {
		return nil, err
	}
	brand := Payload{}
	config, err := readCurrent(ctx, service.DB, "site_config", "site", locale)
	if err == nil {
		brand = config.Payload
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	dictionary, err := readCurrent(ctx, service.DB, "ui_dictionary", "default", locale)
	if err != nil {
		return nil, err
	}
	global, err := readCurrent(ctx, service.DB, "site_config", "global", globalLocale)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	base := defaultNavigation()
	if global != nil {
		base = global.Payload.Navigation
	}
	sections, err := publishedSections(ctx, service.DB, locale, base)
	if err != nil {
		return nil, err
	}
	availableSections := make([]string, 0, len(sections))
	for _, key := range sectionKeys {
		if sections[key] {
			availableSections = append(availableSections, key)
		}
	}
	brandNavigation := brand.Navigation
	brand.Navigation = nil
	return map[string]any{
		"locale": locale, "brand": brand, "navigation": projectNavigation(base, brandNavigation, sections), "modules": home.Payload.Modules,
		"dictionary": normalizeDictionary(dictionary.Payload.Dictionary, nil), "availableLocales": home.AvailableLocales,
		"availableSections": availableSections,
	}, nil
}

/*
projectNavigation 应用本地化标签及链接，并去掉未发布栏目中指向本站的入口。
  - base 提供全局开关和顺序。
  - translatedEntries 提供当前语言的链接、文字及打开方式。
  - sections 提供实际可访问的本站栏目入口。

返回按站点配置排序的导航。已显式配置且全局启用的外链仍可展示。
*/
func projectNavigation(base, translatedEntries []Navigation, sections map[string]bool) []Navigation {
	navigation := make([]Navigation, 0, len(base))
	for _, entry := range base {
		if !entry.Enabled {
			continue
		}
		for _, translated := range translatedEntries {
			if translated.Key == entry.Key {
				entry.Label = translated.Label
				if translated.Href != "" {
					entry.Href = translated.Href
				}
				entry.Target = translated.Target
				break
			}
		}
		if !sections[entry.Key] {
			link, err := url.Parse(entry.Href)
			if err != nil || link.Host == "" || (link.Scheme != "http" && link.Scheme != "https") {
				continue
			}
		}
		if !linkAvailable(entry.Href, sections) {
			entry.Href = sectionPath(entry.Key)
			entry.Target = ""
		}
		navigation = append(navigation, entry)
	}
	sort.SliceStable(navigation, func(a, b int) bool {
		return navigation[a].SortOrder < navigation[b].SortOrder
	})
	return navigation
}

/*
defaultNavigation 生成公开栏目初始路径及稳定顺序。
*/
func defaultNavigation() []Navigation {
	navigation := make([]Navigation, 0, len(sectionKeys))
	for index, key := range sectionKeys {
		navigation = append(navigation, Navigation{Key: key, Href: sectionPath(key), Enabled: true, SortOrder: index})
	}
	return navigation
}

/*
sectionPath 返回预设栏目对应的无语言前缀路径。
  - key 为预设栏目。
*/
func sectionPath(key string) string {
	if key == "home" {
		return "/"
	}
	return "/" + key
}

type sitemapEntry struct {
	Path      string    `json:"path"`
	Locale    string    `json:"locale"`
	UpdatedAt time.Time `json:"updatedAt"`
}

/*
sitemap 使用当前可见快照生成页面、列表及真实详情地址。
  - ctx 控制数据库请求。
*/
func (service *Service) sitemap(ctx context.Context) ([]sitemapEntry, error) {
	rows, err := service.DB.QueryContext(ctx, "SELECT "+currentFields+currentJoin+`
		JOIN languages l ON l.code=h.locale WHERE i.deleted_at IS NULL AND h.visibility=TRUE AND l.enabled=TRUE
		AND l.code<>'und' AND i.kind IN ('page','service','product','article','job')
		ORDER BY l.sort_order,l.code,i.kind,i.id`)
	if err != nil {
		return nil, err
	}
	var items []*Content
	for rows.Next() {
		item, err := scanContent(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		items = append(items, item)
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return nil, err
	}
	results := make([]sitemapEntry, 0, len(items))
	sections := make(map[string]bool)
	for _, key := range sectionKeys {
		open, err := sectionConfigured(ctx, service.DB, key)
		if err != nil {
			return nil, err
		}
		sections[key] = open
	}
	for _, item := range items {
		section := sectionFor(item.Kind, item.Key)
		if !sections[section] {
			continue
		}
		path := "/" + strings.Join([]string{item.Locale, section}, "/")
		if item.Kind != "page" {
			path += "/" + item.ID
		}
		if section == "home" {
			path = "/" + item.Locale
			for _, list := range []string{"services", "products", "news"} {
				if sections[list] {
					results = append(results, sitemapEntry{Path: path + "/" + list, Locale: item.Locale, UpdatedAt: item.PublishedAt})
				}
			}
		}
		results = append(results, sitemapEntry{Path: path, Locale: item.Locale, UpdatedAt: item.PublishedAt})
	}
	return results, nil
}
