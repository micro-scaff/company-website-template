# company-website-template

一个基于 Next.js + Go 开发的企业官网模板，采用 SSR 架构，兼顾 SEO、首屏加载性能与可扩展性，适用于企业官网、品牌官网及产品展示类网站的快速搭建。

项目按三个独立目录组织：

| 目录 | 职责 |
| --- | --- |
| `web/` | Next.js 官网，连接 Go 后服务端渲染已发布的栏目、详情、表单与站点地图。配置方式见[官网说明](web/README.md)。 |
| `admin/` | 使用 React、TypeScript 和 Vite 的管理台，支持内容、媒体、语言、账号及留资管理。见[管理台说明](admin/README.md)。 |
| `server/` | Go 和 MySQL 服务，提供会话与权限、版本化发布、媒体及留资接口。启动方式见[服务端说明](server/README.md)。 |

官网与管理后台独立开发、构建，共用后端接口契约。具体职责、路由和部署方式见[系统架构](docs/design/ARCHITECTURE.md)。

| 文件                 | 主要作用                 | Codex 应该怎么用  |
| ------------------ | -------------------- | ------------ |
| `AGENTS.md`        | **Codex 总规则 / 项目入口** | 每次开发都遵守      |
| `README.md`        | 给人看的项目介绍和启动方法        | 了解项目基本信息     |
| [当前需求范围](docs/requirements/20260923010428-当前需求范围.md) | **当前版本的目标与范围** | 判断需求是否越界 |
| [系统架构](docs/design/ARCHITECTURE.md) | **系统架构和技术边界** | 做技术方案、改结构前阅读 |
| `CONVENTIONS.md`   | 编码、命名、目录、API 等规范     | 写代码时遵守       |
| `ROADMAP.md`       | 未来规划                 | 避免把未来功能提前实现  |
| `DECISIONS.md`     | 重要技术决策及原因            | 避免反复推翻已有决定   |
| `TASKS.md`         | 当前任务 / 待办            | 连续开发时跟踪进度    |
| [测试指南](docs/testing/README.md) | 测试策略和命令 | 修改完成后进行验证 |
| `DEPLOYMENT.md`    | Docker、CI/CD、部署方式    | 涉及部署时读取      |

## 项目材料索引

| 材料 | 位置和用途 |
| --- | --- |
| 需求背景 | [当前需求范围](docs/requirements/20260923010428-当前需求范围.md)记录版本目标、参考场景和核心验收。存在单独的原始 PRD 时，沿用原归档并在定稿需求中引用。 |
| 定稿需求 | [需求归档](docs/requirements/README.md)记录经确认的范围、约束和可验证的验收条件。 |
| 技术方案 | [系统架构](docs/design/ARCHITECTURE.md)记录总体设计，[方案归档](docs/design/README.md)保存具体需求的技术方案与修订。[OpenAPI](contracts/openapi.yaml)记录当前业务接口。 |
| 工单 | 在任务执行时创建 `log/runs/<任务 ID>/work-orders/`，引用对应需求及方案，记录目标、前置条件、可写范围和验收项。见[开发流程](agent-harness/workflows/development.md)。 |
| 测试与验收 | [测试指南](docs/testing/README.md)提供执行入口。实际命令、结果及证据记入 `log/runs/<任务 ID>/docs/verification.md`。 |
| 任务日志 | `log/runs/<任务 ID>/` 保存本地任务账本、阶段、改动和回执。查找和恢复见[任务记录与恢复](agent-harness/workflows/logging.md)。 |
| Agent 维护 | [Agent Harness](agent-harness/README.md)说明角色同步与校验，[维护记录索引](log/reference/README.md)保存随项目共享的可复用结论。 |

需求、方案、Agent 配置和维护结论随仓库共享。按任务生成的工单、执行证据及账本留在本地。
