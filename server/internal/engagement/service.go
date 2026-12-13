/*
Package engagement 实现图片媒体、访客留资和管理端导出。
*/
package engagement

import (
	"database/sql"
	"net/http"
	"os"
	"sync"
	"time"
)

/*
Service 持有留资数据库、私有媒体目录以及进程内限流状态。
*/
type Service struct {
	db          *sql.DB
	mediaRoot   string
	uploadBytes int64
	exportRows  int
	mu          sync.Mutex
	windows     map[string]rateWindow
}

type rateWindow struct {
	count     int
	remaining time.Time
}

/*
New 创建留资与媒体服务并准备媒体目录。
  - db 是已配置的 MySQL 连接池。
  - mediaRoot 是本机私有媒体目录。
  - uploadBytes 为单张图片最大字节数。
  - exportRows 为一次导出允许的最大记录数。

返回可注册 HTTP 路由的服务；目录无法建立时返回错误。
*/
func New(db *sql.DB, mediaRoot string, uploadBytes int64, exportRows int) (*Service, error) {
	if err := os.MkdirAll(mediaRoot, 0o750); err != nil {
		return nil, err
	}
	return &Service{
		db: db, mediaRoot: mediaRoot, uploadBytes: uploadBytes, exportRows: exportRows,
		windows: make(map[string]rateWindow),
	}, nil
}

/*
Register 注册公开提交、媒体读取和受角色保护的查询路由。
  - mux 接收实际路由注册。
  - admin 包装会话、CSRF 与管理员权限检查，布尔值为是否必须是管理员。
*/
func (s *Service) Register(mux *http.ServeMux, admin func(bool, http.HandlerFunc) http.HandlerFunc) {
	mux.HandleFunc("POST /api/v1/public/leads/{type}", s.createLead)
	mux.HandleFunc("GET /api/v1/admin/leads/{type}", admin(true, s.listLeads))
	mux.HandleFunc("GET /api/v1/admin/leads/{type}/export", admin(true, s.exportLeads))
	mux.HandleFunc("GET /api/v1/admin/leads/{type}/{id}", admin(true, s.getLead))
	mux.HandleFunc("GET /api/v1/admin/media", admin(false, s.listMedia))
	mux.HandleFunc("POST /api/v1/admin/media", admin(false, s.uploadMedia))
	mux.HandleFunc("GET /api/v1/admin/media/{id}", admin(false, s.readMedia))
	mux.HandleFunc("GET /media/{id}", s.readPublicMedia)
}
