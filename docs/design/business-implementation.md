# 业务功能实现

需求以[当前需求范围](../requirements/20260923010428-当前需求范围.md)为准。本轮实现官网、管理端及 Go/MySQL 业务，使用独立虚构示例完成本地验收。部署、备份恢复及上线交付后续处理。

## 决策

- 管理员维护账号、语言与站点运行设置，并负责发布、下架、删除及留资管理。内容编辑维护草稿、预览和上传图片。后台接口按当前数据库中的角色和账号状态判断权限。
- 示例站点简体中文为默认语言，同时提供英语和西班牙语。发布及站点选择以接口返回的启用语言为依据。目标译文缺失、栏目关闭、内容下架或语言停用时返回 HTTP 404。语言切换保留目标语言及栏目返回入口。
- 咨询、合作和应聘采用预设字段。合作要求公司、地区和合作说明，招聘列表可选择当页的在招岗位，岗位详情会自动关联对应岗位。电话与邮箱至少填写一个。支持可选的隐私确认文案。
- 官网动态 SSR，公开 API 与预览不缓存业务数据。未配置服务地址的本地官网保留原静态骨架。图片由 Go 按当前公开引用提供，草稿图片和预览有独立会话检查。

## 跨应用契约

接口定义见 [OpenAPI](../../contracts/openapi.yaml)。所有 JSON 成功响应使用 `{data,requestId}`。失败响应使用 `{error:{code,message,fields?},requestId}`。公开路径前缀为 `/api/v1/public`，管理路径前缀为 `/api/v1/admin`。所有 ID 以字符串传送。时间使用带时区的 ISO 8601 字符串。分页对象为 `{items,page,pageSize,total}`。管理端同源请求 `/api/v1/admin`。更改状态的已登录请求携带 `X-CSRF-Token`，登录和写入校验 `Origin`。会话由 HTTP-only cookie 维持。

### 公开接口

| 方法与相对路径 | `data` |
| --- | --- |
| `GET /languages` | `{defaultLocale, languages:[{code,displayName,enabled,sortOrder,direction}]}`。只包含公开可用语言 |
| `GET /site?locale=es` | `{locale, brand, navigation, modules, dictionary, availableLocales, availableSections}`。`availableSections` 列出当前语言可访问的站内栏目入口。`navigation` 还可包含显式配置且全局启用的外链 |
| `GET /content/{kind}?locale=es&page=1&pageSize=12&categoryId=…` | 已发布 `Content` 分页 |
| `GET /content/{kind}/{id}?locale=es` | 已发布 `Content`，`id` 接受稳定 ID 或固定页面键 |
| `GET /content/id/{id}?locale=es` | 按稳定 ID 查询公开的页面、服务、产品、文章或岗位，用于模块关联 |
| `GET /sitemap` | `{entries:[{path,locale,updatedAt}]}`，`path` 为含语言前缀的公开路径 |
| `POST /leads/{type}` | `{id,status}`，提交发送 `Idempotency-Key` |

`Content` 为 `{id,kind,key,locale,payload,availableLocales,publishedAt}`。内容类型为 `service`、`product`、`article`、`job`、`page`、`category`、`site_config`、`ui_dictionary`；固定页面键为 `home`、`about`、`contact`、`partners`、`careers`。接口允许为配置内容提供系统保留的 `und` 语言。栏目使用 `home`、`services`、`products`、`about`、`news`、`contact`、`partners`、`careers`。

通用 payload 为 `{title,summary,body,seoTitle,seoDescription,sortOrder,coverId,coverAlt,categoryId,open,fields,contacts,modules,navigation,dictionary}`，按类型使用。正文的受限文本标记支持标题、列表、粗体和链接。独立一行的 `![替代文字](/media/资源ID)` 引用已上传的正文图片，引用关系随草稿和发布记录保存。预览通过受保护的媒体路径读取，公开访问按当前发布引用判断。`fields` 是受对应类型限制的字符串映射。

模块为 `{id,type,title,body,assetId,mobileAssetId,linkLabel,href,sortOrder,enabled,items}`，条目为 `{title,body,assetId,href,contentId}`。全局配置决定栏目和已匹配的首页模块的启停及相对顺序。语言级导航版面仅覆盖显示文字、地址和打开方式。

`brand.fields` 提供企业名称、Logo、网站图标、主色、联系方式、版权、备案和隐私信息等原有字段。语言级品牌配置还可设置 `contacts` 数组，条目字段为 `{name,region,phone,email,address,mapUrl,qrId}`。官网按照数组顺序展示，既有联系方式继续读取。

### 后台接口

| 方法与相对路径 | 输入及 `data` |
| --- | --- |
| `POST /auth/login`、`POST /auth/logout`、`GET /me` | 登录 `{login,password}`，会话信息 `{user:{id,login,displayName,role,enabled},csrfToken,capabilities}` |
| `GET /users`、`POST /users`、`PUT /users/{id}` | 账号列表，写入 `{login,displayName,role,enabled,password?}`，账号对象不含密钥 |
| `GET /languages`、`POST /languages`、`PUT /languages/{code}` | 列表同公开语言结构并包含停用项。写入 `{code,displayName,enabled,sortOrder,direction}` |
| `GET /languages/template` | `{locale?}` 查询指定内置语言的基础词典对象 |
| `PUT /languages/default` | `{locale}` |
| `GET /content/{kind}?locale=es&status=draft&q=…&page=1` | 分页 `ContentEntry`，含 `{id,kind,key,locale,status,updatedAt,title}` |
| `POST /content/{kind}` | `{key?}`，返回 `{id,kind,key}` |
| `GET /content/{id}/drafts/{locale}`、`PUT /content/{id}/drafts/{locale}` | `Draft` 格式 `{id,kind,key,locale,revision,payload,publication?}`。PUT 输入 `{revision,payload}`，未创建版本为 0，过期版本为 409 |
| `POST /content/{id}/publications/{locale}` | `{revision}`，携带 `Idempotency-Key`，返回当前发布记录 |
| `GET /content/{id}/publications/{locale}` | 发布记录列表，每项 `{id,draftRevision,payload,publishedAt}` |
| `POST /content/{id}/unpublish/{locale}`、`DELETE /content/{id}` | 下架和逻辑删除 |
| `GET /media`、`POST /media`、`GET /media/{id}` | 媒体分页。使用 `multipart/form-data` 字段 `file` 上传图片，返回 `{id,width,height,mimeType,size}`，读取为图片 |
| `GET /leads/{type}`、`GET /leads/{type}/{id}`、`GET /leads/{type}/export` | 分页、详情和 Excel。查询 `from`、`to`、`q`，时间左闭右开 |

留资使用 `consultation`、`partnership`、`application` 三个类型。请求 `{locale,sourcePath,relatedId,name,phone,email,company,country,intent,message,privacyAccepted}`。留资返回同名业务字段并添加 `{id,type,createdAt}`。访客创建响应仅有提交结果和 ID。

管理台通过 `/preview/{id}/{locale}?revision={revision}` 预览草稿，通过 `?publication={publicationId}` 查看同一语言的当前生效记录。两种模式均使用后台会话并禁止收录。已下架或被新版替代的发布 ID 返回 404。

Go 按直接连接地址计入登录和留资限流。经同一个反向代理转发的请求共享额度，可信代理来源识别随部署阶段配置和验证。

## 核心验收

- MySQL 迁移和示例初始化可重跑。保存与发布各有事务，草稿版本和幂等键处理冲突，公开查询只使用当前生效版本。
- 本地通过 Go test、vet、真实 MySQL 和 HTTP 验证基础环境、权限、草稿与发布、留资和导出。前端执行单测、lint、生产构建和 HTTP，并检查移动端导航、表单与管理流程。
- 覆盖 AC-01 至 AC-15 的本地产品行为。AC-16 与实际域名、HTTPS 和上线相关验证进入后续交付阶段。
