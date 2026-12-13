# 测试与验收

`web/`、`admin/` 和 `server/` 共用一个 Git 根。两个前端应用各自在 `web/__test__/` 和 `admin/__test__/` 维护测试，按源码相对于所属应用的路径镜像。在该应用目录安装依赖并运行检查。先读 [项目规则](../../AGENTS.md) 和 [开发流程](../../agent-harness/workflows/development.md)。

## 官网 `web/`

在 `web/` 安装本地 npm 依赖后运行。内置测试入口需要支持 TypeScript 类型擦除的 Node.js，最低版本和本地运行说明见 [Web README](../../web/README.md)。

| 入口 | 验证内容 |
| --- | --- |
| `npm test` | 运行 `web/__test__/lib/navigation.spec.js` 和 `web/__test__/i18n/routing.spec.js`，检查导航、词典和语言切换地址 |
| `npm run lint` | ESLint 检查官网源码 |
| `npm run lint:tests` | ESLint 检查官网镜像测试 |
| `npm run build` | 校验 Next.js 生产构建、类型和静态路由生成 |
| `npm run test:routes` | 运行 `web/__test__/app/routes.spec.js`，通过 HTTP 验证语言重定向、页面路由、SEO、爬虫规则和 404 |
| `npm run test:business` | 对已连接 Go/MySQL 并初始化示例的官网执行真实 HTTP 验收，覆盖动态语言路由、站点地图、SEO 与预览权限 |

路由测试需要先运行 `npm run dev`，或在生产构建后运行 `npm run start`。默认访问 `localhost:3000`，已有本地服务使用其他端口时，为测试设置 `TEST_BASE_URL`。浏览器操作按改动选择语言切换、移动端菜单、键盘与焦点、窄屏溢出等场景。记录浏览器、视口、URL 和实际结果。

HTTP 套件校验已实现的三语页面的 HTML `lang`、语言链接与 SEO 元信息。若构建或开发服务配置了 `SITE_ORIGIN`，运行套件时传入相同的值。生产环境的未知路由当前返回 404，原始错误页缺少 `lang`，因此套件对未知路由校验 HTTP 状态。

## 管理端 `admin/`

在 `admin/` 安装本地 npm 依赖后运行。入口与开发说明见 [Admin README](../../admin/README.md)。

| 入口 | 验证内容 |
| --- | --- |
| `npm test` | 检查测试类型和后台组件，覆盖会话守卫、编辑权限、首语言初始化、草稿冲突、发布及全局模块 |
| `npm run lint` | ESLint 检查管理端源码 |
| `npm run lint:tests` | ESLint 检查管理端镜像测试 |
| `npm run build` | 运行 TypeScript 项目构建并生成 Vite 生产产物 |

## 服务端 `server/`

从 `server/` 使用 mise 管理的 Go 运行以下检查。[服务端说明](../../server/README.md)提供本地启动与端口配置。

| 入口 | 验证内容 |
| --- | --- |
| `mise exec -- go test ./...` | 检查配置、探针、语言约束、示例词典、留资校验、限流和 Excel 文本格式 |
| `mise exec -- go vet ./...` | 检查 Go 模块中的常见错误 |
| `mise exec -- go run ./cmd/api` | 启动本地服务，通过 `/healthz` 与 `/readyz` 验证进程及数据库状态 |

## 业务覆盖与环境

- 单元用例按验收条件补齐本次行为的正常、默认、边界、非法输入、失败恢复和回归分支。组件验证代表性的渲染和操作。路由、语言、请求或共享状态的协作风险使用集成用例。关键用户流程按变更影响使用浏览器验收。
- 新增测试时，把用例纳入对应应用的实际运行入口。增加官网快测文件时同步更新 `web/package.json` 的 `test` 文件列表。
- 业务 API 和数据库的测试入口与隔离数据随对应功能建立。涉及数据、权限或多端联动时，核对[当前需求范围](../requirements/20260923010428-当前需求范围.md)、[系统架构](../design/ARCHITECTURE.md)、实际服务和调用方。外部依赖根据项目规则使用，并记录测试环境前提。
- 验收以实际发现且执行的断言及操作为证据。为每个必跑项记录命令、执行目录、环境、用例和结果。遇到失败、零用例、跳过或阻塞时，记录原因和影响范围。任务证据的本地位置见 [日志与恢复](../../agent-harness/workflows/logging.md)。

## Agent 维护工具

从仓库根运行 `python3 -B agent-harness/scripts/sync-codex.py --check` 校验角色源与 Codex 入口。修改同步或任务恢复工具后，运行 `python3 -B -m unittest discover -s agent-harness/tests -v`。这些用例使用临时项目验证手写配置占位、受管漂移、重复运行、并行回执和缺失派生记录的恢复。维护命令见 [项目 Agent README](../../agent-harness/README.md)。
