/*
本文件将认证、内容、媒体与留资路由装配到标准库 HTTP 服务。
*/
package http

import (
	"context"
	"database/sql"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/micro-scaff/company-website-template/server/internal/auth"
	"github.com/micro-scaff/company-website-template/server/internal/cms"
	"github.com/micro-scaff/company-website-template/server/internal/config"
	"github.com/micro-scaff/company-website-template/server/internal/engagement"
)

/*
NewBusinessHandler 装配公共服务与登录保护，未配置数据库时仍提供运行探针。
  - logger 为结构化日志记录器。
  - db 为已配置的 MySQL 连接池，缺省为 nil。
  - settings 为来源、会话和资源限制参数。

返回服务 HTTP 处理器或配置错误。
*/
func NewBusinessHandler(logger *slog.Logger, db *sql.DB, settings config.Business) (http.Handler, error) {
	if db == nil {
		return NewHandler(logger), nil
	}
	authService, err := auth.New(db, settings.SiteOrigin, settings.SessionTTL, settings.SessionIdle)
	if err != nil {
		return nil, err
	}
	engagementService, err := engagement.New(db, settings.MediaRoot, settings.UploadBytes, settings.ExportRows)
	if err != nil {
		return nil, err
	}
	contentService := &cms.Service{DB: db, RequiredUIKeys: cms.RequiredUIKeys()}
	mux := http.NewServeMux()
	registerProbe(mux, db)
	authService.Register(mux)
	contentService.Register(mux, authService.Protect)
	engagementService.Register(mux, authService.Protect)
	return logRequests(mux, logger), nil
}

/*
registerProbe 注册进程存活及业务就绪探针。
  - mux 为 HTTP 路由器。
  - db 为可选的业务数据库。
*/
func registerProbe(mux *http.ServeMux, db *sql.DB) {
	mux.HandleFunc("GET /healthz", health)
	mux.HandleFunc("GET /readyz", func(w http.ResponseWriter, r *http.Request) {
		if db == nil {
			probeResponse(w, r, http.StatusServiceUnavailable, "{\"status\":\"unavailable\"}\n")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		var migrated bool
		err := db.QueryRowContext(ctx, "SELECT EXISTS (SELECT 1 FROM schema_migrations WHERE version='001_core.sql')").Scan(&migrated)
		if err != nil || !migrated {
			probeResponse(w, r, http.StatusServiceUnavailable, "{\"status\":\"unavailable\"}\n")
			return
		}
		probeResponse(w, r, http.StatusOK, "{\"status\":\"ok\"}\n")
	})
}

/*
probeResponse 写入无缓存的健康检查 JSON 响应。
  - w 为响应写入器。
  - r 为探针请求。
  - status 为 HTTP 探针结果状态。
  - body 为固定 JSON 响应正文。
*/
func probeResponse(w http.ResponseWriter, r *http.Request, status int, body string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if r.Method == http.MethodGet {
		_, _ = w.Write([]byte(body))
	}
}
