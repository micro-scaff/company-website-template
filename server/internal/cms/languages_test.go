/*
本文件验证语言标识不会冲突以及受保护的界面词典模板回退。
*/
package cms

import (
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
)

/*
TestValidLanguageCode 验证官网可解析的语言结构、路径约束及默认语言检查。
@param t 提供测试断言。
*/
func TestValidLanguageCode(t *testing.T) {
	service := &Service{}
	blocked := append([]string{
		"About", "API", "Admin", "Media", "PreView", "UND", "Default", "Template", "robots.txt", "foo/bar",
		"en-US-GB", "en-US-US", "en-GB-oed", "zh-cmn", "abcd", "root", "en-x", "x-local",
		"de-1901-1901", "sl-rozaj-ROZAJ", "en-u-12", "en-t-foo-m0",
		"en-u-ca-buddhist-U-co-phonebk", "en-t-sl-rozaj-ROZAJ-m0-foo",
	}, sectionKeys...)
	for _, code := range blocked {
		if validLanguageCode(code) {
			t.Errorf("不适合官网使用的语言标识 %q 应被拒绝", code)
			continue
		}
		var invalid *api.Error
		err := service.setDefault(t.Context(), code, "tester", "test")
		if !errors.As(err, &invalid) || invalid.Status != http.StatusUnprocessableEntity {
			t.Errorf("不允许将 %q 设为默认语言，实际错误 %v", code, err)
		}
	}
	for _, code := range []string{
		"zh-CN", "en", "es", "fr", "fr-CA", "pt-BR", "zh-Hant-HK", "zh-Hant-TW", "qaa-x-local",
		"es-419", "sl-rozaj-biske", "EN-Latn-us", "en-u-ca-japanese", "en-t-en-m0-foo", "en-t-en-m0-foo-1-m0", "en-posix", "en-x-u-u",
	} {
		if !validLanguageCode(code) {
			t.Errorf("可用语言标识 %q 被意外拒绝", code)
		}
	}
}

/*
TestInvalidLocaleWrite 验证创建、启用和切换默认语言的入口会拒绝不符合 Intl 规则的标识。
@param t 提供测试断言。
*/
func TestInvalidLocaleWrite(t *testing.T) {
	service := &Service{}
	oldCode := "en-US-GB"
	if validLanguageCode(oldCode) {
		t.Fatal("应在访问数据库前拒绝不符合 Intl 规则的标识")
	}
	if !validLanguagePath(oldCode) {
		t.Fatal("已保存的旧标识应允许停用时通过原有路径校验")
	}
	language := Language{Code: oldCode, DisplayName: "测试语言", Direction: "ltr"}
	var invalid *api.Error
	err := service.saveLanguage(t.Context(), language, true, "tester", "test")
	if !errors.As(err, &invalid) || invalid.Status != http.StatusUnprocessableEntity || invalid.Fields["code"] == "" {
		t.Errorf("新建不兼容的语言标识应给出字段错误，实际 %v", err)
	}
	language.Enabled = true
	err = service.saveLanguage(t.Context(), language, false, "tester", "test")
	if !errors.As(err, &invalid) || invalid.Status != http.StatusUnprocessableEntity || invalid.Fields["code"] == "" {
		t.Errorf("启用不兼容的旧标识应给出字段错误，实际 %v", err)
	}
}

/*
TestDictionaryTemplate 验证模板路由要求登录并正确选择内置或简中回退。
  - t 提供测试断言。
*/
func TestDictionaryTemplate(t *testing.T) {
	mux := http.NewServeMux()
	service := &Service{}
	service.Register(mux, func(adminOnly bool, next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Header.Get("X-Test-Session") == "" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			if adminOnly {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			next(w, r)
		}
	})
	path := "/api/v1/admin/languages/template"
	anonymous := httptest.NewRecorder()
	mux.ServeHTTP(anonymous, httptest.NewRequest(http.MethodGet, path, nil))
	if anonymous.Code != http.StatusUnauthorized {
		t.Fatalf("匿名词典模板状态 = %d", anonymous.Code)
	}
	for _, testCase := range []struct{ request, expected string }{
		{request: "EN", expected: "en"},
		{request: "es", expected: "es"},
		{request: "fr", expected: "zh-CN"},
		{request: "", expected: "zh-CN"},
	} {
		request := httptest.NewRequest(http.MethodGet, path+"?locale="+testCase.request, nil)
		request.Header.Set("X-Test-Session", "active")
		response := httptest.NewRecorder()
		mux.ServeHTTP(response, request)
		if response.Code != http.StatusOK {
			t.Fatalf("语言 %q 的状态 = %d，正文 = %s", testCase.request, response.Code, response.Body.String())
		}
		var actual struct {
			Data map[string]any `json:"data"`
		}
		if err := json.Unmarshal(response.Body.Bytes(), &actual); err != nil {
			t.Fatal(err)
		}
		expected, err := demoDictionary(testCase.expected)
		if err != nil {
			t.Fatal(err)
		}
		actualCommon, ok := actual.Data["Common"].(map[string]any)
		if !ok || actualCommon["brand"] != expected["Common"].(map[string]any)["brand"] {
			t.Errorf("语言 %q 没有返回 %q 模板", testCase.request, testCase.expected)
		}
	}
}
