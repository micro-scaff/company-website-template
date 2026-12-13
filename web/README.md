# Web

企业官网应用，使用 Next.js、TypeScript、Tailwind CSS 和 next-intl。

## 本地运行

在 `web` 目录执行 `npm install`、`npm run dev`，访问服务输出的本地地址。未配置业务服务时，根路径跳转至 `/zh-CN`，可独立查看三语页面骨架。

连接已初始化的 Go 服务后，可以访问发布内容、表单和受保护预览。

```sh
GO_API_INTERNAL_URL=http://127.0.0.1:8081 SITE_ORIGIN=http://127.0.0.1:3000 npm run dev
```

`GO_API_INTERNAL_URL` 仅供 Next 在服务端使用。`SITE_ORIGIN` 指向访客实际访问的官网来源。管理端通过[开发代理](../admin/README.md)访问同源预览地址。

## 当前实现

- 首页、业务、产品、关于、新闻、联系、合作和招聘共享已发布的品牌、导航及页脚。业务、产品、新闻和招聘详情使用稳定内容 ID，列表按公开状态分页，新闻可按分类查询。
- 示例数据提供简体中文、英语和西班牙语。连接 Go 后，默认语言、启用语言、方向及界面词典均由站点配置决定。语言切换保留路径、查询参数和锚点，缺译、下架和关闭栏目返回 404。
- 咨询、合作和应聘表单使用同源 `/api/v1/public/leads` 接口。失败保留表单内容，针对同一次请求使用稳定的幂等标识进行重试。
- `/preview/{id}/{locale}?revision={n}` 使用后台的会话凭据读取对应草稿版本。公开媒体从 `/media/{id}` 读取，草稿媒体通过受保护的预览地址读取。
- 公开页面使用发布版本输出 SEO 标题、描述和语言链接。`/sitemap.xml` 只收录 Go 的公开地址清单。`/robots.txt` 限制对后台、预览和 API 的抓取。

页面文件位于 `app/[locale]/`，共用组件位于 `components/site/`，导航配置位于 `config/navigation.ts`。

## 组件职责

- `SiteShell` 组合 `SiteHeader`、主内容与 `SiteFooter`，不承载各区域内部逻辑。
- `PageLayout` 组合 `PageHeader` 与响应式内容网格，独立于具体业务模块。
- `PlaceholderSection` 仅用于色块占位，正式业务组件应逐个替换它，不向其中累加业务判断。
- `Navigation`、`LanguageSwitcher` 接收服务端翻译后的标签；客户端只保留交互，翻译上下文不再下发完整词典。
- `config/navigation.ts` 保存导航配置；`lib/navigation.ts` 保存可独立测试的路径逻辑；`i18n/navigation.ts` 提供 next-intl 路由工具。

## 多语言维护

- `i18n/routing.ts` 保留官网独立运行时的默认语言和原生语言名称。
- `i18n/request.ts` 从 Go 已发布词典加载本地化文案。独立运行时使用 `messages/*.json` 的三语词典。
- `i18n/navigation.ts` 封装始终带语言前缀的链接。
- `messages/*.json` 维护公共文案、栏目名称、默认 SEO 描述、模块标签和表单提示。
- `proxy.ts`：补全语言前缀，排除后台、接口及静态资源；未知页面进入 404。
- `app/[locale]/layout.tsx`：语言根布局、HTML lang、客户端翻译上下文和静态语言参数。
- `app/global-not-found.tsx`：未进入语言布局时的默认语言兜底；通过 Next.js 的 experimental.globalNotFound 开启。

连接 Go 后，在管理端录入语言、词典及首页，发布并启用后即可在官网切换。运营阶段的接口行为见[业务功能实现](../docs/design/business-implementation.md)。

TS/TSX/CSS 中已补充中文职责注释。JSON 不支持注释，词典维护方式统一记录在本节。

## SEO 配置

在开发或生产构建时设置 `SITE_ORIGIN`，填写官网对外的 HTTP 或 HTTPS 来源，例如 `https://www.example.com`。地址可包含端口，不可包含用户信息、查询、片段或根路径以外的路径。

公开栏目使用该值生成 canonical、语言替代地址和站点地图。未配置时，页面仍输出本地化标题和描述。

## 检查

在 `web/` 运行以下命令。测试位于本应用的 `__test__/`，按源码的相对路径组织。

- `npm test` 使用 Node 内置测试工具运行 `__test__/i18n/routing.spec.js` 和 `__test__/lib/navigation.spec.js`，检查词典完整性、导航配置、高亮规则及语言切换目标地址。新增快测时在脚本中登记 spec 路径。测试运行环境需 Node.js 22.7+，推荐 Node.js 24。
- `npm run test:routes` 使用 `__test__/app/routes.spec.js` 检查页面、SEO 元信息、爬虫规则、重定向与 404。先启动本地服务。默认访问 `localhost:3000`，可通过 `TEST_BASE_URL` 指定其他本地端口。若构建或开发服务配置了 `SITE_ORIGIN`，运行测试时传入相同的值。
- `npm run test:business` 检查真实 Go 与 Next 的只读业务流程。先初始化虚构示例站点并启动两端，为测试传入 `GO_API_INTERNAL_URL`、`SITE_ORIGIN` 和可选的 `TEST_BASE_URL`。
- `npm run lint`
- `npm run lint:tests` 检查应用 `__test__/` 中的测试。
- `npm run build`

测试用例位置及验收前提见[项目测试指南](../docs/testing/README.md)。

路由测试不等同于浏览器交互测试；语言下拉框、移动端菜单及视觉布局仍需在浏览器验收。

若运行环境限制 Turbopack 启动子进程或绑定本地端口，可使用 `npm run build -- --webpack` 验证生产构建。

从旧 `app/zh-CN` 结构升级时，如开发服务仍在运行，请重启 `npm run dev`，避免旧路由类型缓存影响后续构建。
