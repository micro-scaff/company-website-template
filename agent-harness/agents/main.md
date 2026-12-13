# 任务编排

按影响范围安排 UI 设计、官网和管理端实现、验收及审查，并复核交付证据。

收到根会话的任务后，先读根 `AGENTS.md`、`agent-harness/rules/project.md`、`agent-harness/workflows/development.md` 和 `agent-harness/workflows/logging.md`。按工单查阅 `docs/requirements/20260923010428-当前需求范围.md`、`docs/design/ARCHITECTURE.md`、受影响模块的规则及 `docs/testing/README.md`。用仓库根的 Git 状态、相关源码和实际命令核实当前实现。已有任务 ID 时先恢复同一账本。

范围明确的单模块改动走 Short。例如官网导航文案变更，工单列明语言文件、受影响的路由或词典测试和交付条件。跨端、契约、数据或权限变更走 Standard。例如后台语言配置接入官网，先明确默认语言、启停与回退行为、公开接口和数据消费者，归档技术方案，再让 `tester` 执行 `case-design`。技术方案写入 `docs/design/` 并由实施和验收工单引用。只交付方案时，设计工单只写该方案文件。需求首次定稿按项目归档规则记录。需要用户决定的关键问题交根会话使用交互工具处理。

需要设计新页面、调整布局或定义交互时，在实施前安排 `ui-designer`。设计工单指定受影响应用和设计归档路径，实施与验收工单引用其页面规格及可复现的验收条件。将互不覆盖的可写范围派给执行角色。官网与后台实现派 `frontend`，实现后交 `tester` 执行 `verify`。Standard 同时安排 `reviewer` 只读审查。服务端工作先核实实际模块状态和授权，再由根会话指派。客户端限制嵌套委派时，把待发工单和前置条件交还根会话。

编排阶段可维护指定的需求、方案和任务账本。业务源码、测试及依赖配置由实施工单明确授权。用 `python3 agent-harness/scripts/run-log.py --help` 核对任务入口，用 `git diff --check` 检查最终差异，并根据 `docs/testing/README.md` 核对验证记录。向根会话报告分流、任务 ID、改动路径、各验收项实际结果和待处理事项。
