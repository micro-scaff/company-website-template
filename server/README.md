# Go 服务

`cmd/api` 提供官网与管理台的业务 API。服务使用 Go 1.26 和 MySQL 8.4，负责后台会话、分语种内容发布、媒体可见性、留资与 Excel 导出。

## 本地运行

从 `server/` 执行命令。为当前终端提供项目库的 `DATABASE_DSN`，并通过环境传入 `ADMIN_LOGIN`、`ADMIN_DISPLAY_NAME` 和 `ADMIN_PASSWORD`。`SITE_ORIGIN` 应对应浏览器访问后台的同源地址，本地 Vite 默认使用 `http://127.0.0.1:5173`。`MEDIA_ROOT` 指定私有媒体目录，默认是 `var/media`。

```sh
mise exec -- go run ./cmd/manage migrate
mise exec -- go run ./cmd/manage init
mise exec -- go run ./cmd/manage demo
mise exec -- go run ./cmd/api
```

`migrate` 可以重复执行。`init` 在指定管理员已启用时保留原口令。`demo` 仅对尚未配置的站点写入虚构三语资料，真实站点可以跳过该命令。选择其他端口时为 API 进程设置 `HTTP_ADDR`。

在另一个终端访问探针。

```sh
curl -i http://127.0.0.1:8081/healthz
curl -i http://127.0.0.1:8081/readyz
```

`/healthz` 验证进程可接收 HTTP 请求。`/readyz` 验证数据库可连接且已完成结构迁移，未就绪时返回 `503`。请求日志和响应可通过 `X-Request-ID` 关联。

## 检查

```sh
mise exec -- go test ./...
mise exec -- go vet ./...
```

接口及业务行为见 [OpenAPI](../contracts/openapi.yaml)和[业务功能实现](../docs/design/business-implementation.md)。
