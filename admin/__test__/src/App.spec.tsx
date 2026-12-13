/**
 * 覆盖后台会话守卫、编辑权限、草稿发布、字段失败及站点配置等界面入口。
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../../src/App'

const adminCapabilities = ['content.read', 'content.write', 'content.preview', 'content.publish', 'content.delete', 'site.manage', 'leads.read', 'leads.export', 'users.manage', 'language.manage']
const editorCapabilities = ['content.read', 'content.write', 'content.preview', 'media.upload']
const languages = {
  defaultLocale: 'zh-CN',
  languages: [
    { code: 'zh-CN', displayName: '简体中文', enabled: true, sortOrder: 10, direction: 'ltr' },
    { code: 'en', displayName: '英语', enabled: true, sortOrder: 20, direction: 'ltr' },
  ],
}

/**
 * 生成与 Go API 相同的响应外壳。
 * @param data 业务数据或错误详情。
 * @param status HTTP 状态。
 * @returns 测试使用的 HTTP 响应。
 */
function answer(data: unknown, status = 200): Response {
  const payload = status >= 400 ? { error: data, requestId: 'test' } : { data, requestId: 'test' }
  return Response.json(payload, { status })
}

/**
 * 建立指定角色的测试会话。
 * @param role 登录用户角色。
 * @returns 带能力清单的示例会话。
 */
function session(role: 'admin' | 'editor') {
  return {
    user: { id: 'account-1', login: 'tester', displayName: '验收用户', enabled: true, role },
    csrfToken: 'csrf-test',
    capabilities: role === 'admin' ? adminCapabilities : editorCapabilities,
  }
}

/**
 * 放置初始历史记录，并用受控请求替换浏览器 Fetch。
 * @param path 当前测试路由。
 * @param handler 根据请求返回对应测试响应。
 * @returns 可检查请求的模拟函数。
 */
function simulate(path: string, handler: (path: string, options: RequestInit) => Response | Promise<Response>) {
  window.history.replaceState(null, '', path)
  const fetch = vi.fn(async (path: string, options: RequestInit) => handler(path.replace('/api/v1/admin', ''), options))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

test('匿名用户不会读取留资，登录后回到原来的受保护页面', async () => {
  const responses = simulate('/admin/leads/consultation', (path, options) => {
    if (path === '/me') return answer({ message: '需要登录。' }, 401)
    if (path === '/auth/login') {
      expect(JSON.parse(String(options.body))).toEqual({ login: 'tester', password: 'example-password' })
      return answer(session('admin'))
    }
    if (path.startsWith('/leads/consultation?')) return answer({ items: [], page: 1, pageSize: 12, total: 0 })
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  const login = await screen.findByLabelText('账号')
  expect(responses.mock.calls.map(([path]) => path)).toEqual(['/api/v1/admin/me'])
  fireEvent.change(login, { target: { value: 'tester' } })
  fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'example-password' } })
  fireEvent.click(screen.getByRole('button', { name: '登录' }))

  expect(await screen.findByRole('heading', { name: '快速咨询' })).toBeTruthy()
  expect(await screen.findByText('没有匹配的留资记录。')).toBeTruthy()
  expect(window.location.pathname).toBe('/admin/leads/consultation')
})

test('编辑直接打开留资地址时显示权限提示，不读取留资', async () => {
  const responses = simulate('/admin/leads/application', (path) => {
    if (path === '/me') return answer(session('editor'))
    throw new Error(`未预期请求 ${path}`)
  })
  render(<App />)
  expect(await screen.findByRole('heading', { name: '权限不足' })).toBeTruthy()
  expect(screen.queryByRole('link', { name: '应聘登记' })).toBeNull()
  expect(responses.mock.calls.map(([path]) => path)).toEqual(['/api/v1/admin/me'])
})

test('草稿保存发生并发冲突时保留输入与版本并提示重新读取', async () => {
  simulate('/admin/content/article/article-1?locale=zh-CN', (path, options) => {
    if (path === '/me') return answer(session('editor'))
    if (path === '/languages') return answer(languages)
    if (path === '/content/article-1/drafts/zh-CN' && options.method === 'PUT') {
      expect(new Headers(options.headers).get('X-CSRF-Token')).toBe('csrf-test')
      const body = JSON.parse(String(options.body))
      expect(body.revision).toBe(2)
      expect(body.payload.title).toBe('当前未保存标题')
      return answer({ message: '草稿版本已变化。' }, 409)
    }
    if (path === '/content/article-1/drafts/zh-CN') return answer({
      id: 'article-1', kind: 'article', key: 'fixture', locale: 'zh-CN', revision: 2, payload: { title: '已有标题' },
    })
    throw new Error(`未预期请求 ${path}`)
  })
  vi.spyOn(window, 'confirm').mockReturnValue(false)

  render(<App />)
  const title = await screen.findByLabelText('标题', { exact: true }) as HTMLInputElement
  expect(title.value).toBe('已有标题')
  expect(screen.queryByRole('button', { name: '发布该语言' })).toBeNull()
  fireEvent.change(title, { target: { value: '当前未保存标题' } })
  fireEvent.click(screen.getByRole('combobox', { name: '编辑语言' }))
  fireEvent.click(screen.getByRole('option', { name: '英语' }))
  expect(window.location.search).toBe('?locale=zh-CN')
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))

  expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringContaining('当前输入已保留'))
  expect(title.value).toBe('当前未保存标题')
  expect(screen.getByRole('button', { name: '重新读取服务端版本' })).toBeTruthy()
})

test('管理员按当前草稿版本和幂等键发布指定语言', async () => {
  const keys: string[] = []
  simulate('/admin/content/article/article-1?locale=en', (path, options) => {
    if (path === '/me') return answer(session('admin'))
    if (path === '/languages') return answer(languages)
    if (path === '/content/article-1/drafts/en') return answer({
      id: 'article-1', kind: 'article', key: 'fixture', locale: 'en', revision: 3, payload: { title: 'English update' },
    })
    if (path === '/content/article-1/publications/en') {
      const headers = new Headers(options.headers)
      expect(headers.get('X-CSRF-Token')).toBe('csrf-test')
      const key = headers.get('Idempotency-Key') ?? ''
      expect(key).toMatch(/^[a-z0-9-]{36}$/)
      keys.push(key)
      expect(JSON.parse(String(options.body))).toEqual({ revision: 3 })
      return answer({ id: 'publication-1', draftRevision: 3, payload: { title: 'English update' }, publishedAt: '2026-12-13T10:00:00Z' })
    }
    if (path === '/content/article-1/unpublish/en') return answer({ status: 'unpublished' })
    throw new Error(`未预期请求 ${path}`)
  })
  render(<App />)
  const publish = await screen.findByRole('button', { name: '发布该语言' })
  fireEvent.click(publish)
  const confirmation = within(await screen.findByRole('dialog'))
  expect(keys).toEqual([])
  fireEvent.click(confirmation.getByRole('button', { name: '取消' }))
  fireEvent.click(publish)
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '确认发布' }))

  await waitFor(() => expect(screen.getByText('en已发布，线上内容将从当前发布版本读取。')).toBeTruthy())
  const preview = screen.getByRole('link', { name: '预览草稿（新窗口）' })
  expect(preview.getAttribute('href')).toBe('/preview/article-1/en?revision=3')
  const published = screen.getByRole('link', { name: '查看当前发布内容（新窗口）' })
  expect(published.getAttribute('href')).toBe('/preview/article-1/en?publication=publication-1')

  fireEvent.click(screen.getByRole('button', { name: '下架该版本' }))
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '确认下架' }))
  expect(await screen.findByText('en已下架。')).toBeTruthy()
  expect(screen.queryByRole('link', { name: '查看当前发布内容（新窗口）' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '发布该语言' }))
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '确认发布' }))
  expect(await screen.findByText('en已发布，线上内容将从当前发布版本读取。')).toBeTruthy()
  expect(keys).toHaveLength(2)
  expect(keys[0]).not.toBe(keys[1])
})

test('服务端错误关联实际业务与 SEO 字段，保留输入并聚焦第一处错误', async () => {
  simulate('/admin/content/article/article-1?locale=zh-CN', (path, options) => {
    if (path === '/me') return answer(session('editor'))
    if (path === '/languages') return answer(languages)
    if (path === '/content/article-1/drafts/zh-CN' && options.method === 'PUT') {
      return answer({ code: 'invalid_payload', message: '请检查内容字段。', fields: {
        'fields.publishedDate': '日期格式错误。', seoDescription: '搜索说明过长。',
      } }, 422)
    }
    if (path === '/content/article-1/drafts/zh-CN') return answer({
      id: 'article-1', kind: 'article', key: 'fixture', locale: 'zh-CN', revision: 1, payload: { title: '日期测试' },
    })
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  const date = await screen.findByLabelText('展示日期')
  const description = screen.getByLabelText('SEO 描述')
  fireEvent.change(date, { target: { value: '日期待改' } })
  fireEvent.change(description, { target: { value: '保留用户输入' } })
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))

  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '请检查内容字段。')
  expect(date.getAttribute('aria-invalid')).toBe('true')
  expect(description.getAttribute('aria-invalid')).toBe('true')
  expect(document.getElementById(date.getAttribute('aria-describedby') || '')?.textContent).toBe('日期格式错误。')
  expect(document.getElementById(description.getAttribute('aria-describedby') || '')?.textContent).toBe('搜索说明过长。')
  expect(date).toHaveProperty('value', '日期待改')
  expect(description).toHaveProperty('value', '保留用户输入')
  expect(document.activeElement).toBe(date)
})

test('折叠模块的资源错误展开并聚焦提交顺序对应的图片字段', async () => {
  simulate('/admin/content/page/home-1?locale=zh-CN', (path, options) => {
    if (path === '/me') return answer(session('admin'))
    if (path === '/languages') return answer(languages)
    if (path === '/content/home-1/drafts/zh-CN' && options.method === 'PUT') {
      return answer({ code: 'invalid_media', message: '有图片不存在。', fields: { 'modules.0.items.0.assetId': '请重新选择图片。' } }, 422)
    }
    if (path === '/content/home-1/drafts/zh-CN') return answer({
      id: 'home-1', kind: 'page', key: 'home', locale: 'zh-CN', revision: 1, payload: { title: '首页', modules: [
        { id: 'target', type: 'cards', title: '目标模块', sortOrder: 20, items: [{ assetId: 'missing-image' }] },
        { id: 'first', type: 'cards', title: '靠前模块', sortOrder: 10, items: [] },
      ] },
    })
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  const field = await screen.findByLabelText('条目图片', { exact: true })
  expect(field.closest('details')).toHaveProperty('open', false)
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '有图片不存在。')
  expect(field.closest('details')).toHaveProperty('open', true)
  expect(field.getAttribute('aria-invalid')).toBe('true')
  expect(document.activeElement).toBe(field)
})

test('从媒体库插入正文图片，保存受控图片引用和选中的替代文本', async () => {
  const imageId = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  const draft = { id: 'article-1', kind: 'article', key: 'fixture', locale: 'zh-CN', revision: 1, payload: { title: '正文测试', body: '展台照片' } }
  simulate('/admin/content/article/article-1?locale=zh-CN', (path, options) => {
    if (path === '/me') return answer(session('editor'))
    if (path === '/languages') return answer(languages)
    if (path === '/content/article-1/drafts/zh-CN' && options.method === 'PUT') {
      const { payload } = JSON.parse(String(options.body))
      expect(payload.body).toBe(`![展台照片](/media/${imageId})\n\n`)
      return answer({ ...draft, revision: 2, payload })
    }
    if (path === '/content/article-1/drafts/zh-CN') return answer(draft)
    if (path.startsWith('/media?')) return answer({ items: [{ id: imageId, width: 24, height: 24 }], page: 1, pageSize: 8, total: 1 })
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  const body = await screen.findByLabelText('正文', { exact: true }) as HTMLTextAreaElement
  body.setSelectionRange(0, body.value.length)
  fireEvent.click(screen.getByRole('button', { name: '插入图片' }))
  const picker = within(screen.getByRole('group', { name: '正文图片' }))
  expect(picker.getByLabelText('正文图片替代文本')).toHaveProperty('value', '展台照片')
  fireEvent.click(picker.getByRole('button', { name: '选择已有图片' }))
  fireEvent.click(await picker.findByRole('button', { name: /选择 24 × 24 图片/ }))
  fireEvent.click(picker.getByRole('button', { name: '插入到正文' }))
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))
  expect(await screen.findByText('草稿版本 2 已保存。')).toBeTruthy()
})

test('品牌配置按显示顺序保存多条联系方式，校验失败保留相应地址链接', async () => {
  simulate('/admin/content/site_config/site-1?locale=zh-CN', (path, options) => {
    if (path === '/me') return answer(session('admin'))
    if (path === '/languages') return answer(languages)
    if (path === '/content/site-1/drafts/zh-CN' && options.method === 'PUT') {
      const { payload } = JSON.parse(String(options.body))
      expect(payload.contacts).toEqual([{ name: '研发部' }, { name: '接待处', mapUrl: '错误的地址' }])
      return answer({ code: 'invalid_payload', message: '请检查内容字段。', fields: { 'contacts.1.mapUrl': '请输入正确的地址链接。' } }, 422)
    }
    if (path === '/content/site-1/drafts/zh-CN') return answer({
      id: 'site-1', kind: 'site_config', key: 'site', locale: 'zh-CN', revision: 1, payload: { fields: { companyName: '虚构企业' } },
    })
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  const add = await screen.findByRole('button', { name: '添加联系方式' })
  fireEvent.click(add)
  fireEvent.click(add)
  const first = within(screen.getByRole('group', { name: '联系方式 1' }))
  const second = within(screen.getByRole('group', { name: '联系方式 2' }))
  fireEvent.change(first.getByLabelText('联系人或部门'), { target: { value: '接待处' } })
  fireEvent.change(first.getByLabelText('地址跳转链接'), { target: { value: '错误的地址' } })
  fireEvent.change(second.getByLabelText('联系人或部门'), { target: { value: '研发部' } })
  fireEvent.click(first.getByRole('button', { name: '下移' }))
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))
  const corrected = within(screen.getByRole('group', { name: '联系方式 2' })).getByLabelText('地址跳转链接')
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '请检查内容字段。')
  expect(corrected).toHaveProperty('value', '错误的地址')
  expect(corrected.getAttribute('aria-invalid')).toBe('true')
  expect(document.activeElement).toBe(corrected)
})

test('有已发布关联的新闻分类不能下架，确认前说明影响并保留当前发布', async () => {
  simulate('/admin/content/category/category-1?locale=en', (path) => {
    if (path === '/me') return answer(session('admin'))
    if (path === '/languages') return answer(languages)
    if (path === '/content/category-1/drafts/en') return answer({
      id: 'category-1', kind: 'category', key: 'fixture', locale: 'en', revision: 1, payload: { title: 'Company news' },
      publication: { id: 'publication-1', draftRevision: 1, payload: { title: 'Company news' }, publishedAt: '2026-12-13T10:00:00Z' },
    })
    if (path === '/content/category-1/unpublish/en') return answer({ code: 'category_in_use', message: '当前已发布内容仍在使用此分类。' }, 409)
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: '下架该版本' }))
  const confirmation = within(await screen.findByRole('dialog'))
  expect(confirmation.getByText(/已发布的关联内容须先更换或清除分类/)).toBeTruthy()
  fireEvent.click(confirmation.getByRole('button', { name: '确认下架' }))
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '当前已发布内容仍在使用此分类。')
  expect(screen.queryByRole('button', { name: '重新读取服务端版本' })).toBeNull()
  expect(screen.getByRole('link', { name: '查看当前发布内容（新窗口）' })).toBeTruthy()
})

test('空站可用已登记且未启用的首种语言准备首页', async () => {
  simulate('/admin/site', (path) => {
    if (path === '/me') return answer(session('admin'))
    if (path === '/languages') return answer({ defaultLocale: '', languages: [{ ...languages.languages[0], enabled: false }] })
    if (path.startsWith('/content/page?')) {
      expect(new URLSearchParams(path.split('?')[1]).get('locale')).toBe('zh-CN')
      return answer({ items: [{ id: 'home-1', key: 'home' }], page: 1, pageSize: 12, total: 1 })
    }
    if (path === '/content/home-1/drafts/zh-CN') return answer({ id: 'home-1', kind: 'page', key: 'home', locale: 'zh-CN', revision: 0, payload: {} })
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: '编辑首页' }))
  expect(await screen.findByLabelText('标题', { exact: true })).toBeTruthy()
  expect(window.location.search).toBe('?locale=zh-CN')
})

test('新增内容使用所选编辑语言，无需先提交列表筛选', async () => {
  simulate('/admin/content/article', (path, options) => {
    if (path === '/me') return answer(session('editor'))
    if (path === '/languages') return answer(languages)
    if (path.startsWith('/content/article?')) return answer({ items: [], page: 1, pageSize: 12, total: 0 })
    if (path === '/content/article' && options.method === 'POST') return answer({ id: 'article-new' }, 201)
    if (path === '/content/article-new/drafts/en') return answer({ id: 'article-new', kind: 'article', key: '', locale: 'en', revision: 0, payload: {} })
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  const language = await screen.findByRole('combobox', { name: '语言' })
  await waitFor(() => expect(language).toHaveProperty('disabled', false))
  fireEvent.click(language)
  fireEvent.click(await screen.findByRole('option', { name: '英语' }))
  fireEvent.click(screen.getByRole('button', { name: '新增新闻资讯' }))
  expect(await screen.findByLabelText('标题', { exact: true })).toBeTruthy()
  expect(window.location.search).toBe('?locale=en')
  expect(screen.getByLabelText('上传封面图片')).toHaveProperty('accept', 'image/jpeg,image/png,image/gif')
})

test('离开的草稿保存响应不会清除另一篇草稿的离开确认', async () => {
  let finishSave: (() => void) | undefined
  let originalSignal: AbortSignal | null | undefined
  simulate('/admin/content/article/article-1?locale=zh-CN', (path, options) => {
    if (path === '/me') return answer(session('editor'))
    if (path === '/languages') return answer(languages)
    if (path.startsWith('/content/article?')) return answer({
      items: [{ id: 'article-2', key: 'fixture-2', locale: 'zh-CN', title: '第二篇', status: 'draft' }], page: 1, pageSize: 12, total: 1,
    })
    if (path === '/content/article-1/drafts/zh-CN') {
      const first = { id: 'article-1', kind: 'article', key: 'fixture-1', locale: 'zh-CN', revision: 1, payload: { title: '第一篇' } }
      if (options.method !== 'PUT') return answer(first)
      originalSignal = options.signal
      return new Promise<Response>((resolve) => {
        finishSave = () => resolve(answer({ ...first, revision: 2 }))
      })
    }
    if (path === '/content/article-2/drafts/zh-CN') return answer({
      id: 'article-2', kind: 'article', key: 'fixture-2', locale: 'zh-CN', revision: 1, payload: { title: '第二篇' },
    })
    throw new Error(`未预期请求 ${path}`)
  })
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)

  render(<App />)
  fireEvent.change(await screen.findByLabelText('标题', { exact: true }), { target: { value: '第一篇正在保存' } })
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))
  fireEvent.click(screen.getByRole('link', { name: '返回内容列表' }))
  fireEvent.click(await screen.findByRole('link', { name: '编辑内容' }))
  const nextTitle = await screen.findByLabelText('标题', { exact: true })
  fireEvent.change(nextTitle, { target: { value: '第二篇尚未保存' } })
  await act(async () => finishSave?.())
  expect(originalSignal?.aborted).toBe(true)

  confirm.mockReturnValue(false)
  fireEvent.click(screen.getByRole('link', { name: '返回内容列表' }))
  expect(window.location.pathname).toBe('/admin/content/article/article-2')
  expect(nextTitle).toHaveProperty('value', '第二篇尚未保存')
})

test('全站模块使用默认语言首页的现有模块编号', async () => {
  simulate('/admin/content/site_config/global-1?locale=und', (path, options) => {
    if (path === '/me') return answer(session('admin'))
    if (path === '/languages') return answer(languages)
    if (path === '/content/global-1/drafts/und' && options.method === 'PUT') {
      const { revision, payload } = JSON.parse(String(options.body))
      expect(revision).toBe(1)
      expect(payload.modules).toEqual([expect.objectContaining({ id: 'existing-banner', enabled: true, title: '' })])
      return answer({ id: 'global-1', kind: 'site_config', key: 'global', locale: 'und', revision: 2, payload })
    }
    if (path === '/content/global-1/drafts/und') return answer({
      id: 'global-1', kind: 'site_config', key: 'global', locale: 'und', revision: 1, payload: {},
    })
    if (path.startsWith('/content/page?')) return answer({ items: [{ id: 'home-1', key: 'home' }], page: 1, pageSize: 12, total: 1 })
    if (path === '/content/home-1/drafts/zh-CN') return answer({
      payload: { modules: [{ id: 'existing-banner', type: 'banner', title: '本地化标题', sortOrder: 10, enabled: true }] },
    })
    throw new Error(`未预期请求 ${path}`)
  })

  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: '加入首页模块' }))
  expect(await screen.findByText('模块编号 existing-banner')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))
  expect(await screen.findByText('草稿版本 2 已保存。')).toBeTruthy()
})
