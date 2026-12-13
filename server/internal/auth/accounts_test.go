/*
本文件验证账号角色与启用状态何时必须触发最后管理员保护。
*/
package auth

import "testing"

/*
TestRemovesActiveAdministrator 检查停用、降权和维持原权限的边界。
  - t 提供测试断言。
*/
func TestRemovesActiveAdministrator(t *testing.T) {
	cases := []struct {
		name      string
		oldRole   string
		oldStatus string
		next      accountInput
		removes   bool
	}{
		{name: "降权启用的管理员", oldRole: "admin", oldStatus: "active", next: accountInput{Role: "editor", Enabled: true}, removes: true},
		{name: "停用启用的管理员", oldRole: "admin", oldStatus: "active", next: accountInput{Role: "admin"}, removes: true},
		{name: "保留启用的管理员", oldRole: "admin", oldStatus: "active", next: accountInput{Role: "admin", Enabled: true}},
		{name: "降权已停用的管理员", oldRole: "admin", oldStatus: "disabled", next: accountInput{Role: "editor", Enabled: true}},
		{name: "提升编辑为管理员", oldRole: "editor", oldStatus: "active", next: accountInput{Role: "admin", Enabled: true}},
	}
	for _, testCase := range cases {
		t.Run(testCase.name, func(t *testing.T) {
			if got := removesActiveAdministrator(testCase.oldRole, testCase.oldStatus, testCase.next); got != testCase.removes {
				t.Fatalf("管理员保护触发状态 = %v，期望 %v", got, testCase.removes)
			}
		})
	}
}
