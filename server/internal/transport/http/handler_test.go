/*
本文件验证探针路由、响应及请求编号日志。
*/
package http

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

/*
TestHealthRouting 验证健康路由的响应、方法限制和未注册地址。
  - t 提供测试断言。
*/
func TestHealthRouting(t *testing.T) {
	cases := []struct {
		name   string
		method string
		path   string
		status int
		body   string
	}{
		{name: "存活", method: http.MethodGet, path: "/healthz", status: http.StatusOK, body: "{\"status\":\"ok\"}\n"},
		{name: "仅响应头", method: http.MethodHead, path: "/healthz", status: http.StatusOK},
		{name: "拒绝写入", method: http.MethodPost, path: "/healthz", status: http.StatusMethodNotAllowed},
		{name: "非探针子路径", method: http.MethodGet, path: "/healthz/extra", status: http.StatusNotFound},
		{name: "数据库未就绪", method: http.MethodGet, path: "/readyz", status: http.StatusServiceUnavailable},
	}
	handler := NewHandler(slog.New(slog.NewJSONHandler(io.Discard, nil)))
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(testCase.method, testCase.path, nil))
			if response.Code != testCase.status {
				t.Fatalf("状态码 = %d，期望 %d", response.Code, testCase.status)
			}
			if testCase.status == http.StatusOK {
				if got := response.Header().Get("Content-Type"); got != "application/json; charset=utf-8" {
					t.Errorf("Content-Type = %q", got)
				}
				if got := response.Header().Get("Cache-Control"); got != "no-store" {
					t.Errorf("Cache-Control = %q", got)
				}
				if got := response.Header().Get("Content-Length"); got != "16" {
					t.Errorf("Content-Length = %q", got)
				}
				if got := response.Body.String(); got != testCase.body {
					t.Errorf("正文 = %q，期望 %q", got, testCase.body)
				}
			}
		})
	}
}

/*
TestRequestLog 验证错误状态、请求编号，以及原始请求参数不进入日志。
  - t 提供测试断言。
*/
func TestRequestLog(t *testing.T) {
	var output bytes.Buffer
	handler := NewHandler(slog.New(slog.NewJSONHandler(&output, nil)))
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/unknown-path?test=invalid", nil))

	var record struct {
		RequestID string `json:"requestId"`
		Status    int    `json:"status"`
	}
	if err := json.Unmarshal(output.Bytes(), &record); err != nil {
		t.Fatal(err)
	}
	if record.RequestID == "" || record.RequestID != response.Header().Get("X-Request-ID") {
		t.Error("日志和响应的请求编号应一致且非空")
	}
	if record.Status != http.StatusNotFound {
		t.Errorf("日志状态 = %d，期望 %d", record.Status, http.StatusNotFound)
	}
	if strings.Contains(output.String(), "unknown-path") || strings.Contains(output.String(), "test=invalid") {
		t.Error("请求日志包含了原始路径或查询字符串")
	}
}
