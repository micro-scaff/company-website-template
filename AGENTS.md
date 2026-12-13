# company-website-template

## 项目结构

server 是服务端

web 是面向用户的前端

admin 是面向管理员的页面

## 项目 Agent

- 开始任务时检查 Git 工作区和相关目录的 `AGENTS.md`，读取[项目规则](agent-harness/rules/project.md)。官网和后台任务另读[前端规则](agent-harness/rules/frontend.md)。修改官网前还要读 [web/AGENTS.md](web/AGENTS.md) 及本地安装的 Next.js 对应文档。
- 根据[当前需求范围](docs/requirements/20260923010428-当前需求范围.md)和[系统架构](docs/design/ARCHITECTURE.md)核对目标，再检查代码和命令确认实现状态。仓库根维护共享文档和 Agent 配置。`web/` 和 `admin/` 各自维护依赖、构建和 `__test__/`，从受影响的应用目录运行检查。
- 根会话负责用户沟通和最终交付，`main` 负责分流、协调工单与核对交付。常规改动走 Short，跨端、公共契约、数据和权限改动走 Standard。需要用户决定的关键歧义由根会话通过 Codex 交互式提问。详见[开发流程](agent-harness/workflows/development.md#需求澄清)。
- 官网或后台涉及页面布局、界面状态、主要交互或设计规范时，由 [UI 设计角色](agent-harness/agents/ui-designer.md) 明确设计及验收要点，再交前端实施和测试验证。
- 定稿需求按项目时区和首次定稿时间归档到[需求目录](docs/requirements/README.md)。技术方案正文归档到[方案目录](docs/design/README.md)，后续修订沿用原路径。用户明确要求只读时在会话中交付。
- 通过[任务记录与恢复](agent-harness/workflows/logging.md)查找任务 ID、工单和验收记录。项目已验证且可复用的结论见[维护记录索引](log/reference/README.md)。
- 用[测试指南](docs/testing/README.md)选择可复现的命令和环境，用[工具说明](agent-harness/workflows/codex-tools.md)选择浏览器、设计或审查入口。维护角色源和 Codex 配置时读取 [Agent Harness](agent-harness/README.md)。

## 代码审查

- 检查官网语言前缀、默认语言跳转、翻译键一致性以及语言切换相关的路径、查询参数和锚点。按变更核对直接访问、HTTP 状态、SEO 元信息和移动端交互。
- 涉及后台或接口时核对真实调用方和共享契约。草稿、发布、权限或留资功能依照实际实现和测试验证可见性及失败路径。
- 审查角色只读检查差异，报告文件位置、触发条件、影响和验证依据。由实施者修复，`tester` 复验。
