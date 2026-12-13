/*
Package http 提供 API 服务的 HTTP 路由与请求日志入口。
*/
package http

import (
	"crypto/rand"
	"log/slog"
	"net/http"
	"time"

	"github.com/micro-scaff/company-website-template/server/internal/platform/api"
)

/*
NewHandler 注册运行探针并提供统一的请求编号及完成日志。
  - logger 接收 HTTP 请求日志。

返回可传给 http.Server 的 HTTP 处理器。
*/
func NewHandler(logger *slog.Logger) http.Handler {
	mux := http.NewServeMux()
	registerProbe(mux, nil)
	return logRequests(mux, logger)
}

/*
logRequests 为路由分配请求编号并记录结果，同时隔离单次处理异常。
  - mux 为已经注册的 HTTP 路由。
  - logger 为结构化请求日志记录器。
*/
func logRequests(mux http.Handler, logger *slog.Logger) http.Handler {
	return http.HandlerFunc(func(response http.ResponseWriter, request *http.Request) {
		started := time.Now()
		requestID := rand.Text()
		response.Header().Set("X-Request-ID", requestID)
		recorded := &statusWriter{ResponseWriter: response}

		request = api.WithRequestID(request, requestID)
		defer func() {
			if err := recover(); err != nil {
				if recorded.status == 0 {
					api.Fail(recorded, request, http.StatusInternalServerError, "internal_error", "处理请求失败，请稍后重试。", nil)
				}
				logger.ErrorContext(request.Context(), "HTTP 处理异常", "requestId", requestID, "route", request.Pattern)
			}
			status := recorded.status
			if status == 0 {
				status = http.StatusOK
			}
			logger.InfoContext(request.Context(), "HTTP 请求已完成",
				"requestId", requestID,
				"method", request.Method,
				"route", request.Pattern,
				"status", status,
				"durationMs", time.Since(started).Milliseconds(),
			)
		}()
		mux.ServeHTTP(recorded, request)
	})
}

/*
health 返回当前 HTTP 进程的存活状态。
  - response 用于设置探针响应头和正文。
  - request 用于区分 GET 与 HEAD。
*/
func health(response http.ResponseWriter, request *http.Request) {
	probeResponse(response, request, http.StatusOK, "{\"status\":\"ok\"}\n")
}

/*
statusWriter 记录完成日志所需的最终 HTTP 状态码。
*/
type statusWriter struct {
	http.ResponseWriter
	status int
}

/*
WriteHeader 转发状态码并记录首个最终响应状态。
  - status 是 HTTP 状态码。
*/
func (writer *statusWriter) WriteHeader(status int) {
	if status >= 200 && writer.status == 0 {
		writer.status = status
	}
	writer.ResponseWriter.WriteHeader(status)
}

/*
Write 写入响应正文，确保隐式的 200 状态也记录到请求日志。
  - content 是当前响应的正文片段。

返回写入字节数和底层写入错误。
*/
func (writer *statusWriter) Write(content []byte) (int, error) {
	if writer.status == 0 {
		writer.status = http.StatusOK
	}
	return writer.ResponseWriter.Write(content)
}

/*
Unwrap 返回底层响应写入器以保持标准库响应控制能力。
*/
func (writer *statusWriter) Unwrap() http.ResponseWriter {
	return writer.ResponseWriter
}
