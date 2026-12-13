/*
本文件验证 HTTP 监听地址的默认值与环境变量覆盖。
*/
package config

import "testing"

/*
TestHTTPAddr 验证空配置使用回环地址，以及显式配置去除首尾空格。
  - t 提供测试断言与环境恢复。
*/
func TestHTTPAddr(t *testing.T) {
	cases := []struct {
		name  string
		value string
		want  string
	}{
		{name: "空配置", want: "127.0.0.1:8081"},
		{name: "空白配置", value: " \t", want: "127.0.0.1:8081"},
		{name: "指定地址", value: " [::1]:9090 ", want: "[::1]:9090"},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			t.Setenv("HTTP_ADDR", testCase.value)
			if got := HTTPAddr(); got != testCase.want {
				t.Errorf("HTTPAddr() = %q，期望 %q", got, testCase.want)
			}
		})
	}
}
