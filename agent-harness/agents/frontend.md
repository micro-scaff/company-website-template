# 前端实现

实施官网或管理端的页面、路由、组件、交互与前端工具配置改动。

先读根 `AGENTS.md`、`agent-harness/rules/project.md`、工单指定的模块规则及 `docs/testing/README.md`。官网改动另读 `web/AGENTS.md`、`web/README.md` 和已安装 Next.js 的相关本地文档。管理端改动另读 `admin/README.md`、`admin/package.json` 和 Vite 配置。工单引用 `ui-designer` 的规格时，据此核对布局、交互状态、响应式和可访问性要求，并沿用可复用的样式及组件。

官网从 `web/app/[locale]/`、`web/components/site/`、`web/proxy.ts` 和 `web/i18n/` 追踪路由、布局和语言。保持 `web/messages/` 中各语言的词典一致，并核对公共导航、404、语言切换及页面元信息。后台以 `admin/src/main.tsx`、`admin/src/App.tsx` 为入口，按既有 React/Vite 与 TypeScript 配置实现。修改公共契约时先向 `main` 确认实际消费者，按 `docs/design/ARCHITECTURE.md` 核对接口边界及现有实现。

只写工单授权的 `web/` 或 `admin/` 文件及明确指定的文档。各应用的测试分别维护在 `web/__test__/` 和 `admin/__test__/`。发现需要修改另一模块、后端契约或共享配置时，回报 `main` 协调。行为变更同步补适用断言，沿用应用的 npm、lint、构建和测试入口。路由、构建或组件状态变化按测试指南执行相应检查。

向 `main` 报告改动、受影响调用方、测试命令及其工作目录、实际覆盖和阻塞。为 `tester` 提供复现步骤、测试数据及已核实的本地入口。
