/*
Package config 读取 API 进程的环境配置。
*/
package config

import (
	"os"
	"strings"
)

/*
HTTPAddr 读取 HTTP_ADDR。未配置或仅包含空白时返回本机回环地址和默认端口。
*/
func HTTPAddr() string {
	address := strings.TrimSpace(os.Getenv("HTTP_ADDR"))
	if address == "" {
		return "127.0.0.1:8081"
	}
	return address
}
