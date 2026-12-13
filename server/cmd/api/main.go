/*
Command api 启动企业官网的 Go HTTP 服务并管理进程退出。
*/
package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/micro-scaff/company-website-template/server/internal/config"
	"github.com/micro-scaff/company-website-template/server/internal/platform/storage"
	httptransport "github.com/micro-scaff/company-website-template/server/internal/transport/http"
)

/*
main 装配 HTTP 服务，接收终止信号并在运行失败时返回非零退出码。
*/
func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil)).With("service", "api")
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if err := run(ctx, config.HTTPAddr(), logger); err != nil {
		logger.Error("HTTP 服务退出", "error", err)
		os.Exit(1)
	}
}

/*
run 监听 HTTP 请求，在收到取消信号后限时等候在途请求完成。
  - ctx 指示服务何时停止。
  - address 是要绑定的 TCP 地址。
  - logger 写入启动、退出和请求日志。

服务正常关闭时返回 nil，监听、服务运行或关闭失败时返回错误。
*/
func run(ctx context.Context, address string, logger *slog.Logger) error {
	settings, err := config.ReadBusiness()
	if err != nil {
		return err
	}
	var db *sql.DB
	if settings.DatabaseDSN != "" {
		db, err = storage.Open(settings.DatabaseDSN)
		if err != nil {
			return errors.New("DATABASE_DSN 配置无效")
		}
		defer db.Close()
	}
	handler, err := httptransport.NewBusinessHandler(logger, db, settings)
	if err != nil {
		return err
	}

	listener, err := net.Listen("tcp", address)
	if err != nil {
		return fmt.Errorf("监听 HTTP 地址: %w", err)
	}

	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	serveError := make(chan error, 1)
	go func() {
		serveError <- server.Serve(listener)
	}()
	logger.Info("HTTP 服务已启动", "address", listener.Addr().String())

	select {
	case err := <-serveError:
		if !errors.Is(err, http.ErrServerClosed) {
			return fmt.Errorf("处理 HTTP 请求: %w", err)
		}
	case <-ctx.Done():
		shutdownContext, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := server.Shutdown(shutdownContext); err != nil {
			return fmt.Errorf("关闭 HTTP 服务: %w", err)
		}
	}
	logger.Info("HTTP 服务已停止")
	return nil
}
