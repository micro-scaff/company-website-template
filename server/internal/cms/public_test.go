/*
本文件验证全局首页配置与导航关闭对公开模块的影响。
*/
package cms

import "testing"

/*
TestProjectModules 验证站点级配置改变首页顺序和启用状态，同时保持语言内容。
  - t 提供测试断言。
*/
func TestProjectModules(t *testing.T) {
	modules := []Module{
		{ID: "banner", Type: "banner", Title: "企业介绍", Href: "/en/partners#apply", LinkLabel: "合作", SortOrder: 10, Enabled: true},
		{ID: "intro", Type: "positioning", Title: "企业定位", SortOrder: 20, Enabled: true},
		{ID: "offers", Type: "cooperation", Title: "合作方式", SortOrder: 30, Enabled: true},
		{ID: "consult", Type: "consultation", Title: "快速咨询", SortOrder: 40, Enabled: true},
	}
	overrides := map[string]Module{
		"intro":   {ID: "intro", Title: "不能覆盖语言标题", SortOrder: 5, Enabled: true},
		"consult": {ID: "consult", SortOrder: 4, Enabled: false},
	}
	sections := map[string]bool{"partners": false, "contact": true}
	visible := projectModules(modules, overrides, sections)
	if len(visible) != 2 || visible[0].ID != "intro" || visible[0].Title != "企业定位" || visible[1].ID != "banner" {
		t.Fatalf("模块的语言文本、全局顺序或可见性不符: %#v", visible)
	}
	if visible[1].Href != "" || visible[1].LinkLabel != "" {
		t.Fatalf("关闭栏目仍保留入口: %#v", visible[1])
	}
	if modules[0].Href == "" || modules[1].SortOrder != 20 {
		t.Fatal("公开投影修改了原发布快照")
	}
}

/*
TestProjectNavigation 验证未发布语言的固定页入口被过滤，已配置的外链仍可使用。
  - t 提供测试断言。
*/
func TestProjectNavigation(t *testing.T) {
	base := []Navigation{
		{Key: "home", Href: "/", Enabled: true, SortOrder: 1},
		{Key: "about", Href: "/about", Enabled: true, SortOrder: 2},
		{Key: "contact", Href: "/contact", Enabled: true, SortOrder: 3},
		{Key: "products", Href: "/products", Enabled: true, SortOrder: 4},
		{Key: "partners", Href: "https://example.invalid/partners", Enabled: false, SortOrder: 5},
	}
	translated := []Navigation{
		{Key: "about", Label: "Company", Href: "https://example.invalid/about", Target: "_blank"},
		{Key: "products", Href: "/contact", Target: "_blank"},
	}
	available := map[string]bool{"home": true, "about": false, "contact": false, "products": true, "partners": false}
	items := projectNavigation(base, translated, available)
	if len(items) != 3 || items[0].Key != "home" || items[1].Key != "about" || items[2].Key != "products" {
		t.Fatalf("公开导航的栏目或顺序不符: %#v", items)
	}
	if items[1].Href != translated[0].Href || items[1].Label != "Company" || items[1].Target != "_blank" {
		t.Errorf("外链配置未保留: %#v", items[1])
	}
	if items[2].Href != "/products" || items[2].Target != "" {
		t.Errorf("无效的内部链接未回退至可访问栏目: %#v", items[2])
	}
}

/*
TestNormalizeDictionary 验证扁平和嵌套辞典格式统一，并拒绝覆盖冲突。
  - t 提供测试断言。
*/
func TestNormalizeDictionary(t *testing.T) {
	fields := make(map[string]string)
	raw := map[string]any{"Common": map[string]any{"brand": "企业"}, "Common.skip": "跳到正文"}
	normalized := normalizeDictionary(raw, fields)
	if len(fields) > 0 {
		t.Fatalf("预期词典可接受: %v", fields)
	}
	common, ok := normalized["Common"].(map[string]any)
	if !ok || common["brand"] != "企业" || common["skip"] != "跳到正文" {
		t.Fatalf("词典嵌套结果不符: %#v", normalized)
	}
	raw["Common.brand"] = "冲突"
	normalizeDictionary(raw, fields)
	if fields["dictionary"] == "" {
		t.Fatal("重复路径应被拒绝")
	}
}
