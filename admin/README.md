# Admin

Admin 是企业官网的后台管理系统。

当前入口为 `src/main.tsx`，包含 Vite 和 React 起始页面。在 `admin/` 执行 `npm install` 后，可用 `npm run dev` 启动开发服务。

## 检查

- `npm test` 检查 `admin/__test__/` 中的镜像测试类型并运行 Vitest 组件测试。用例按源码在 `admin/` 内的相对路径存放。测试环境支持 Node.js 20.19 或更高版本的 20.x、22.12 或更高版本的 22.x，以及 24 或更高版本。
- `npm run lint` 检查后台代码，`npm run lint:tests` 单独检查 `admin/__test__/`。
- `npm run build` 运行 TypeScript 检查及 Vite 生产构建。

测试依赖和验收范围见[项目测试指南](../docs/testing/README.md)。
