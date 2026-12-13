/*
本文件验证正文图片、联系方式与内容字段的发布约束。
*/
package cms

import (
	"errors"
	"maps"
	"strings"
	"testing"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
)

/*
TestPayloadAssetFields 验证图片与字段路径一起注册，可被公开投影检查。
  - t 提供测试断言。
*/
func TestPayloadAssetFields(t *testing.T) {
	const imageID = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
	payload := Payload{
		Body: "正文\r\n  ![办公图片](/media/" + imageID + ")\r\n![远程图](https://example.invalid/image.png)",
		Contacts: []Contact{
			{QRID: "contact-qr"},
		},
		Modules: []Module{
			{AssetID: "banner", Items: []ModuleItem{{AssetID: "entry"}}},
		},
	}
	want := map[string]string{
		imageID:      "body",
		"contact-qr": "contacts.0.qrId",
		"banner":     "modules.0.assetId",
		"entry":      "modules.0.items.0.assetId",
	}
	if fields := payloadAssetFields(payload); !maps.Equal(fields, want) {
		t.Fatalf("媒体引用字段 = %v，期望 %v", fields, want)
	}
}

/*
TestContactValidation 验证联系信息只能随本地化品牌发布，并定位无效地址和 SEO 字段。
  - t 提供测试断言。
*/
func TestContactValidation(t *testing.T) {
	payload := Payload{
		Title: "测试企业",
		Fields: map[string]string{
			"phone": "+44 20 7946 0100",
		},
		Contacts: []Contact{
			{Name: "行政部", Region: "西班牙", Address: "示例地址", MapURL: "https://example.invalid/map"},
		},
	}
	if err := validatePayload("site_config", "site", payload, true); err != nil {
		t.Fatalf("旧字段和新联系方式应可共同发布: %v", err)
	}
	var problem *api.Error
	if err := validatePayload("page", "about", payload, false); !errors.As(err, &problem) || problem.Fields["contacts"] == "" {
		t.Fatalf("公开页面的草稿应拒绝品牌联系方式: %v", err)
	}
	payload.Contacts[0].MapURL = "#"
	payload.Contacts[0].Address = ""
	payload.SEOTitle = strings.Repeat("题", 161)
	if err := validatePayload("site_config", "site", payload, true); !errors.As(err, &problem) {
		t.Fatalf("应返回内容校验错误: %v", err)
	}
	for _, field := range []string{"contacts.0.address", "contacts.0.mapUrl", "seoTitle"} {
		if problem.Fields[field] == "" {
			t.Errorf("缺少 %s 的字段错误: %v", field, problem.Fields)
		}
	}
}
