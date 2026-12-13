# 官网管理后台

管理端提供按角色授权的站点配置、分语言草稿与发布、媒体、账号和三类留资查询。浏览器通过同源 `/api/v1/admin` 访问 Go 服务。深链接和静态资源使用 `/admin/` 基础路径。后台发布前可打开受保护的官网草稿预览。

本地启动 Go 与官网后，在 `admin/` 执行 `npm run dev`，访问命令返回的 `/admin/` 地址。Go 的 `SITE_ORIGIN` 应使用该浏览器地址的来源部分，保持协议、主机和端口一致。开发与预览默认将 API 转发至 `http://127.0.0.1:8081`，将官网草稿预览转发至 `http://127.0.0.1:3000`。本次执行可通过 `ADMIN_API_TARGET` 和 `ADMIN_WEB_TARGET` 覆盖代理目标。

管理员可发布、下架、管理账号和下载筛选结果。编辑可保存草稿、预览及上传图片。初始账号由服务端初始化。留资时间筛选和 Excel 查询均采用左闭右开的 UTC 区间。

## 检查

- `npm test` 检查 `admin/__test__/` 中的镜像测试类型并运行 Vitest 组件测试。用例按源码在 `admin/` 内的相对路径存放。测试环境支持 Node.js 20.19 或更高版本的 20.x、22.12 或更高版本的 22.x，以及 24 或更高版本。
- `npm run lint` 检查后台代码，`npm run lint:tests` 单独检查 `admin/__test__/`。
- `npm run build` 运行 TypeScript 检查及 Vite 生产构建。

测试依赖和验收范围见[项目测试指南](../docs/testing/README.md)。
