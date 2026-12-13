/*
本文件读取启用 MySQL 业务时需要的站点及运行限制。
*/
package config

import (
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
)

/*
Business 描述 Go 服务的数据库、同源认证与媒体留资配置。
*/
type Business struct {
	DatabaseDSN string
	SiteOrigin  string
	MediaRoot   string
	SessionTTL  time.Duration
	SessionIdle time.Duration
	UploadBytes int64
	ExportRows  int
}

/*
ReadBusiness 读取进程环境中的业务配置。
如果未配置 DATABASE_DSN，服务只运行存活及未就绪探针。
*/
func ReadBusiness() (Business, error) {
	settings := Business{
		DatabaseDSN: strings.TrimSpace(os.Getenv("DATABASE_DSN")),
		SiteOrigin:  textValue("SITE_ORIGIN", "http://127.0.0.1:5173"),
		MediaRoot:   textValue("MEDIA_ROOT", "var/media"),
	}
	if settings.DatabaseDSN == "" {
		return settings, nil
	}
	var err error
	settings.SessionTTL, err = durationValue("SESSION_TTL", 24*time.Hour)
	if err != nil {
		return settings, err
	}
	settings.SessionIdle, err = durationValue("SESSION_IDLE_TTL", 2*time.Hour)
	if err != nil {
		return settings, err
	}
	if settings.SessionIdle > settings.SessionTTL {
		return settings, fmt.Errorf("SESSION_IDLE_TTL 不得超过 SESSION_TTL")
	}
	settings.UploadBytes, err = numberValue("UPLOAD_MAX_BYTES", 5*1024*1024, 20*1024*1024)
	if err != nil {
		return settings, err
	}
	size, err := numberValue("EXPORT_MAX_ROWS", 5000, 20000)
	settings.ExportRows = int(size)
	return settings, err
}

/*
textValue 读取去除首尾空格的环境变量。
  - name 为变量名。
  - fallback 为缺省值。
*/
func textValue(name, fallback string) string {
	value := strings.TrimSpace(os.Getenv(name))
	if value == "" {
		return fallback
	}
	return value
}

/*
durationValue 读取有界的 Go 时长配置。
  - name 为变量名。
  - fallback 为缺省值。
*/
func durationValue(name string, fallback time.Duration) (time.Duration, error) {
	raw := textValue(name, "")
	if raw == "" {
		return fallback, nil
	}
	value, err := time.ParseDuration(raw)
	if err != nil || value <= 0 || value > 90*24*time.Hour {
		return 0, fmt.Errorf("%s 需要为有效时长且最长 2160h", name)
	}
	return value, nil
}

/*
numberValue 读取指定范围内的正整数。
  - name 为变量名。
  - fallback 为缺省值。
  - maximum 为最大允许值。
*/
func numberValue(name string, fallback, maximum int64) (int64, error) {
	raw := textValue(name, "")
	if raw == "" {
		return fallback, nil
	}
	value, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || value < 1 || value > maximum {
		return 0, fmt.Errorf("%s 需要为 1 至 %d 的正整数", name, maximum)
	}
	return value, nil
}
