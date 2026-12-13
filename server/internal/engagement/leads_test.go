/*
本文件验证预设表单、筛选边界、请求限流与导出文本语义。
*/
package engagement

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

/*
TestLeadFields 验证跨语言来源、国际电话及类型专属字段。
  - t 提供断言与分组。
*/
func TestLeadFields(t *testing.T) {
	consultation := leadInput{Locale: "es", SourcePath: "/es/contact?source=home", Name: " Ana ", Phone: "+34 061 230 450"}
	if fields := normalizeLead(&consultation, "consultation"); len(fields) != 0 || consultation.Name != "Ana" {
		t.Fatalf("有效咨询校验失败，字段问题为 %v", fields)
	}
	partnership := leadInput{Locale: "en", SourcePath: "/zh-CN/partners", Name: "Kai", Email: "bad address"}
	fields := normalizeLead(&partnership, "partnership")
	for _, key := range []string{"sourcePath", "email", "company", "country", "intent"} {
		if fields[key] == "" {
			t.Errorf("预期合作申请拒绝字段 %s", key)
		}
	}
	application := leadInput{Locale: "en", SourcePath: "/en/careers", Name: "Jules", Email: "jules@example.invalid"}
	if fields := normalizeLead(&application, "application"); len(fields) != 1 || fields["relatedId"] == "" {
		t.Errorf("预期只提示缺少岗位，得到 %v", fields)
	}
	var posted leadInput
	if err := json.Unmarshal([]byte(`{"locale":"en","company":"Example company","country":"US","privacyAccepted":true}`), &posted); err != nil {
		t.Fatal(err)
	}
	if posted.Company != "Example company" || posted.Country != "US" || !posted.PrivacyAccepted {
		t.Fatal("表单专属字段未从请求对象读取")
	}
}

/*
TestLeadFilter 验证日期转换为 UTC，结束时间使用排除边界。
  - t 提供测试断言。
*/
func TestLeadFilter(t *testing.T) {
	request := httptest.NewRequest("GET", "/?from=2026-12-13T08:00:00%2B08:00&to=2026-12-13T20:00:00%2B08:00&q=Ada", nil)
	request.SetPathValue("type", "consultation")
	filter, err := buildLeadFilter(request)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(filter.where, "created_at >= ?") || !strings.Contains(filter.where, "created_at < ?") {
		t.Error("留资时间条件未使用左闭右开")
	}
	begin := filter.args[1].(time.Time)
	end := filter.args[2].(time.Time)
	if got := begin.Format(time.RFC3339); got != "2026-12-13T00:00:00Z" || end.Sub(begin) != 12*time.Hour {
		t.Errorf("筛选时间转换不正确，得到 %v 至 %v", begin, end)
	}
}

/*
TestLeadRateWindow 验证达到限制时拦截，并在窗口结束后接受提交。
  - t 提供测试断言。
*/
func TestLeadRateWindow(t *testing.T) {
	service := Service{windows: make(map[string]rateWindow)}
	now := time.Now()
	for count := 0; count < 30; count++ {
		if !service.allowLead("127.0.0.1", now) {
			t.Fatalf("第 %d 次提交提前触发限流", count+1)
		}
	}
	if service.allowLead("127.0.0.1", now) || !service.allowLead("127.0.0.1", now.Add(time.Minute)) {
		t.Error("限流窗口边界不正确")
	}
}

/*
TestLeadWorkbook 验证文件为可读取的压缩工作簿，并以文本写入手机号和访客输入。
  - t 提供测试断言。
*/
func TestLeadWorkbook(t *testing.T) {
	var output bytes.Buffer
	records := []leadRecord{{
		ID: "0012345", CreatedAt: time.Date(2026, 12, 13, 0, 3, 5, 0, time.UTC),
		leadInput: leadInput{Locale: "en", Name: "=1+1", Phone: "+00123456789", leadFields: leadFields{Message: "A & B"}},
	}}
	if err := writeWorkbook(context.Background(), &output, "consultation", records); err != nil {
		t.Fatal(err)
	}
	book, err := zip.NewReader(bytes.NewReader(output.Bytes()), int64(output.Len()))
	if err != nil {
		t.Fatal(err)
	}
	sheet, err := book.Open("xl/worksheets/sheet1.xml")
	if err != nil {
		t.Fatal(err)
	}
	defer sheet.Close()
	contents, err := io.ReadAll(sheet)
	if err != nil {
		t.Fatal(err)
	}
	text := string(contents)
	for _, want := range []string{`r="F2" t="inlineStr"`, "+00123456789", "0012345", "=1+1", "A &amp; B", "2026-12-13T00:03:05Z"} {
		if !strings.Contains(text, want) {
			t.Errorf("导出工作表缺少 %s", want)
		}
	}
	if strings.Contains(text, "<f>") {
		t.Error("访客输入被写为电子表格公式")
	}
}
