# 前端实现规则

`web/` 和 `admin/` 是同一 Git 仓库中的独立前端应用，分别使用各自的依赖、配置、脚本和 `__test__/`。先核对受影响应用的 `package.json`、锁文件、ESLint 与 TypeScript 配置，再从该应用目录运行[测试指南](../../docs/testing/README.md)中的检查。

## 官网

- 按 [web/AGENTS.md](../../web/AGENTS.md) 阅读已安装版本的 Next.js 本地文档。页面由 `web/app/[locale]/` 管理，站点外壳、导航和页脚由 `web/components/site/` 组合。沿用服务端获取翻译及客户端处理交互的边界，按已有组件分层放置样式。
- 导航配置在 `web/config/navigation.ts`，纯路径逻辑在 `web/lib/navigation.ts`，带语言前缀的路由工具在 `web/i18n/navigation.ts`。改动路由时同时核对 `web/proxy.ts`、404、页面元信息、默认语言跳转、查询参数和锚点。
- 当前语言来自 `web/i18n/routing.ts` 和 `web/messages/`，页面提供简体中文、英文和西班牙语。新增界面文案时同时补齐对应词典及适用的无障碍标签，避免把示例企业文案写入可复用模板。
- 官网当前是页面骨架。涉及表单、内容发布、动态语言或草稿预览时，以实际路由和接口为验收依据，并明确依赖的后台或服务端功能。

## 管理后台

- 应用入口为 `admin/index.html`、`admin/src/main.tsx` 和 `admin/src/App.tsx`，由独立 Vite 工程构建。沿用应用内组件样式、ESLint 和 TypeScript 工程引用。
- 改动管理页、鉴权或预览联动时先核对现有页面和拟使用的真实接口。后台和官网通过地址与接口契约协作，各自维护应用源码。现有示例页面是初始化骨架。

## 注释与测试

- 新增或改动手写 JavaScript、TypeScript 及测试时，在文件头、具名函数、方法及组件声明前使用 `/** … */` 形式的多行中文注释。文件头说明职责，声明按适用情况说明行为、参数、返回值和边界，测试文件说明覆盖的场景。保留框架指令和必要声明的位置。
- 测试放在实际应用根的 `__test__/`，镜像源码相对于该应用的层级。`web/lib/navigation.ts` 对应 `web/__test__/lib/navigation.spec.js`，`admin/src/App.tsx` 对应 `admin/__test__/src/App.spec.tsx`。按语法使用 `.spec.js`、`.spec.ts`、`.spec.jsx` 或 `.spec.tsx`。浏览器套件放在相应应用的 `__test__/e2e/`，通过该应用的独立入口运行。
- 新增、修改或修复可观察行为时，验证受影响的可达单元分支，复用有效断言。按风险补组件状态与交互、路由及请求集成、浏览器关键流程。历史欠测行为按任务风险安排。
- 优先复用已有可运行的测试框架。缺少可用运行器时通过项目包管理器接入兼容的 Vitest，按层级选择必要的 DOM 或浏览器工具。测试纳入一次性运行入口、适用的 lint、类型检查和现有 CI。零用例或必跑断言失败时以非零状态退出。
- 改动路由、渲染、依赖或构建配置时执行受影响的构建。样式和交互变更在浏览器核对相关视口、键盘操作与状态。已有的项目级 UI/UX Pro Max 用于设计参考，见[工具说明](../workflows/codex-tools.md)。
