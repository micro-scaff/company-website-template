/**
 * 内容编辑器的媒体、品牌、模块和导航字段。
 */
import { useEffect, useRef, useState } from 'react'
import { adminApiPath, api, messageFor, query } from '../api'
import { siteSections } from '../model'
import type { ContentEntry, ContentKind, Draft, Media, Module, ModuleItem, NavigationItem, Page, Payload, Session } from '../model'
import { Feedback, Field, Pagination, TextArea } from '../ui'
import { useLoad } from '../resources'

type Labels = Record<string, string>
const contentFieldLabels: Partial<Record<ContentKind, Labels>> = {
  site_config: {
    companyName: '企业名称', primaryColor: '品牌主色', email: '企业邮箱', phone: '企业电话',
    address: '办公地址', wechatId: '企业微信', copyright: '版权信息', filing: '备案信息', privacyText: '隐私确认文案', privacyUrl: '隐私说明链接',
  },
  service: {
    positioning: '业务定位', scope: '服务内容', standards: '服务标准', audience: '适用客户',
    value: '价值体现', process: '服务流程', cooperation: '合作方式', consultationLabel: '咨询按钮文字',
  },
  product: {
    scope: '服务范围', audience: '适用客户', process: '服务流程', priceMode: '价格类型',
    price: '参考价格或说明', currency: '币种', priceUnit: '计价单位', sla: '服务级别',
    deliverables: '交付内容', notes: '补充说明', consultationLabel: '咨询按钮文字',
  },
  article: { publishedDate: '展示日期' },
  job: { location: '工作地点', department: '所属部门', responsibilities: '岗位职责', employmentType: '工作性质', requirements: '任职要求', applyInstructions: '投递说明' },
  page: { mission: '使命', vision: '愿景', culture: '企业文化', formDescription: '表单说明' },
}

const moduleLabels: Labels = {
  banner: 'Banner', services: '业务介绍', positioning: '核心定位', process: '服务流程', advantages: '核心优势',
  cooperation: '合作模式', consultation: '快速咨询', strengths: '企业实力', text: '通用内容',
  intro: '简介', mission: '使命愿景', culture: '企业文化', locations: '办公地点', contact: '联系方式',
  steps: '步骤', cards: '卡片', gallery: '图片组', image: '图片', overview: '概览',
}

/**
 * 编辑正文格式源码，支持安全的段落、标题、列表、粗体及普通链接。
 * @param props 正文、错误提示和变更回调。
 * @returns 带格式按钮的正文编辑器。
 */
export function BodyEditor({ value, error, change }: { value: string; error?: string; change: (value: string) => void }) {
  const input = useRef<HTMLTextAreaElement>(null)

  /**
   * 将所选文字转换为一种允许的正文格式，并将焦点还给编辑区。
   * @param format 要插入的格式。
   * @returns {void} 无返回值。
   */
  function insert(format: 'heading' | 'list' | 'bold' | 'link'): void {
    const editor = input.current
    if (!editor) return
    const { selectionStart: start, selectionEnd: end } = editor
    const selected = value.slice(start, end)
    const before = value.slice(0, start)
    const after = value.slice(end)
    const blockPrefix = before && !before.endsWith('\n') ? '\n\n' : ''
    let fragment: string
    switch (format) {
      case 'heading': fragment = `${blockPrefix}## ${selected || '标题'}\n`; break
      case 'list': fragment = `${blockPrefix}${(selected || '条目').split('\n').map((line) => `- ${line}`).join('\n')}\n`; break
      case 'bold': fragment = `**${selected || '重点文字'}**`; break
      case 'link': fragment = `[${selected || '链接文字'}](https://example.invalid/)`; break
    }
    const updated = before + fragment + after
    if (updated.length > 30000) return
    change(updated)
    requestAnimationFrame(() => {
      editor.focus()
      if (format === 'link') {
        editor.setSelectionRange(start + fragment.indexOf('https://'), start + fragment.length - 1)
      } else {
        editor.setSelectionRange(start + fragment.length, start + fragment.length)
      }
    })
  }

  return <div className="stack">
    <div className="action-row" role="group" aria-label="正文格式">
      <button type="button" onClick={() => insert('heading')}>插入标题</button>
      <button type="button" onClick={() => insert('list')}>插入列表</button>
      <button type="button" onClick={() => insert('bold')}>加粗</button>
      <button type="button" onClick={() => insert('link')}>插入链接</button>
    </div>
    <TextArea ref={input} label="正文" name="body" rows={8} maxLength={30000} value={value} error={error}
      hint="用空行分隔段落。标题、列表、加粗和普通链接可在草稿预览中查看。" onChange={(event) => change(event.target.value)} />
  </div>
}

/**
 * 展示可用于草稿的媒体库，选择时将资源编号回填。
 * @param props 媒体选中回调。
 * @returns 媒体分页列表。
 */
function MediaLibrary({ choose }: { choose: (id: string) => void }) {
  const [page, setPage] = useState(1)
  const result = useLoad<Page<Media>>(`/media${query({ page, pageSize: 8 })}`)
  return <div className="stack">
    <Feedback error={result.error} retry={result.reload} status={result.pending ? '正在读取图片…' : undefined} />
    {result.data && <>
      {(result.data.items ?? []).length ? (
        <div className="grid-fields">
          {result.data.items.map((item) => <button key={item.id} type="button" className="media-option" onClick={() => choose(item.id)}>
            <img alt="" src={`${adminApiPath}/media/${encodeURIComponent(item.id)}`} loading="lazy" />
            <span>选择 {item.width} × {item.height} 图片</span>
            <small>{item.id}</small>
          </button>)}
        </div>
      ) : <p className="empty">媒体库中暂时没有图片。</p>}
      <Pagination result={result.data} change={setPage} />
    </>}
  </div>
}

/**
 * 在现有媒体与新上传图片之间选择，返回媒体稳定编号。
 * @param props 当前编号、内容上下文和更新回调。
 * @returns 图片选择控件。
 */
export function AssetField({ label, value, alt, session, change }: {
  label: string; value: string; alt?: string; session: Session; change: (value: string) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [browse, setBrowse] = useState(false)
  const latestChange = useRef(change)
  const uploadRequest = useRef<AbortController | null>(null)

  useEffect(() => {
    latestChange.current = change
  }, [change])
  useEffect(() => () => uploadRequest.current?.abort(), [])

  /**
   * 上传独立图片并保留原选择直至上传成功。
   * @param file 准备上传的图片。
   * @returns 上传操作结束时完成。
   */
  async function upload(file: File): Promise<void> {
    setBusy(true)
    setError('')
    const controller = new AbortController()
    uploadRequest.current = controller
    const body = new FormData()
    body.set('file', file)
    try {
      const asset = await api<Media>('/media', { method: 'POST', body, signal: controller.signal }, session.csrfToken)
      if (!controller.signal.aborted) latestChange.current(asset.id)
    } catch (failure) {
      if (!controller.signal.aborted) setError(messageFor(failure))
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <div className="stack media-field">
    <Field label={label} value={value} hint="可从媒体库选择或填入已有图片的资源编号。" maxLength={64} disabled={busy} onChange={(event) => change(event.target.value)} />
    {/^[a-z\d_-]{8,64}$/i.test(value) && <img src={`${adminApiPath}/media/${encodeURIComponent(value)}`} alt={alt || `${label}预览`} loading="lazy" />}
    <div className="action-row">
      <button type="button" onClick={() => setBrowse(!browse)} aria-expanded={browse}>{browse ? '收起媒体库' : '选择已有图片'}</button>
      {value && <button type="button" onClick={() => change('')} disabled={busy}>取消引用</button>}
    </div>
    {browse && <MediaLibrary choose={(id) => { change(id); setBrowse(false) }} />}
    {session.capabilities.includes('media.upload') && <Field label={`上传${label}`} type="file" accept="image/jpeg,image/png,image/gif" disabled={busy} onChange={(event) => {
      const file = event.currentTarget.files?.[0]
      event.currentTarget.value = ''
      if (file) void upload(file)
    }} />}
    <Feedback error={error} status={busy ? '正在上传图片…' : undefined} />
  </div>
}

/**
 * 交换相邻条目并重算展示顺序。
 * @param items 当前展示列表。
 * @param index 要移动的条目下标。
 * @param offset 向上或向下移动一格。
 * @returns 更新顺序的新列表。
 */
function move<T extends { sortOrder: number }>(items: T[], index: number, offset: number): T[] {
  const next = [...items]
  const other = index + offset
  if (other < 0 || other >= next.length) return items
  const previous = next[index]
  next[index] = next[other]
  next[other] = previous
  return next.map((item, position) => ({ ...item, sortOrder: (position + 1) * 10 }))
}

/**
 * 编辑预设栏目显示、链接标题、顺序及打开方式。
 * @param props 当前栏目、是否编辑全站设置和更新回调。
 * @returns 栏目编辑表单。
 */
export function NavigationFields({ value, global, change }: {
  value: NavigationItem[]; global: boolean; change: (value: NavigationItem[]) => void
}) {
  const [showDefaults, setShowDefaults] = useState(false)
  const defaults = Object.entries(siteSections).map(([key, label], index) => ({
    key, label: global ? label : '', href: key === 'home' ? '/' : `/${key}`, target: '_self', enabled: true, sortOrder: (index + 1) * 10,
  }))
  let items = value.length ? [...value].sort((a, b) => a.sortOrder - b.sortOrder) : []
  if (!items.length && showDefaults) items = defaults

  return <section className="subpanel stack">
    <div className="block-header"><h3>{global ? '全站栏目' : '当前语言导航'}</h3>
      {!items.length && <button type="button" onClick={() => { setShowDefaults(true); change(defaults) }}>载入预设栏目</button>}
    </div>
    <p className="muted">{global ? '关闭栏目会影响公开导航、路由、关联入口和对应表单。' : '保留空标题时使用站点默认栏目名称。'}</p>
    {items.map((item, index) => <fieldset key={item.key} className="subpanel stack">
      <legend>{siteSections[item.key as keyof typeof siteSections] || item.key}</legend>
      {global ? <div className="action-row">
        <label className="check"><input type="checkbox" checked={item.enabled} onChange={(event) => change(items.map((entry) => entry.key === item.key ? { ...entry, enabled: event.target.checked } : entry))} />启用栏目</label>
        <button type="button" disabled={index === 0} onClick={() => change(move(items, index, -1))}>上移</button>
        <button type="button" disabled={index === items.length - 1} onClick={() => change(move(items, index, 1))}>下移</button>
      </div> : <div className="grid-fields">
        <Field label="导航名称" value={item.label} onChange={(event) => change(items.map((entry) => entry.key === item.key ? { ...entry, label: event.target.value } : entry))} />
        <Field label="链接地址" value={item.href} placeholder="/ 或 https://…" onChange={(event) => change(items.map((entry) => entry.key === item.key ? { ...entry, href: event.target.value } : entry))} />
        <label className="field"><span className="label">打开方式</span><select value={item.target || '_self'} onChange={(event) => change(items.map((entry) => entry.key === item.key ? { ...entry, target: event.target.value } : entry))}><option value="_self">当前窗口</option><option value="_blank">新窗口</option></select></label>
      </div>}
    </fieldset>)}
  </section>
}

const emptyItem: ModuleItem = { title: '', body: '', assetId: '', href: '', contentId: '' }

/**
 * 列出页面模块并编辑各模块的内容、资源及顺序。
 * @param props 当前模块、会话、全局模式及变更回调。
 * @returns 可对模块和条目进行调整的表单。
 */
export function ModuleFields({ value, global, referenceLocale, session, change }: {
  value: Module[]; global?: boolean; referenceLocale?: string; session: Session; change: (value: Module[]) => void
}) {
  const items = [...value].sort((a, b) => a.sortOrder - b.sortOrder)
  const [type, setType] = useState('banner')
  const [moduleId, setModuleId] = useState('')
  const [importing, setImporting] = useState(false)
  const [feedback, setFeedback] = useState<{ error?: string; status?: string }>({})
  const validModuleId = /^[a-z0-9][a-z0-9_-]{0,79}$/.test(moduleId) && !items.some((item) => item.id === moduleId)

  /**
   * 将默认语言首页的真实模块标识加入全站排序，保留已经配置的规则。
   * @returns 读取结束后完成。
   */
  async function importHome(): Promise<void> {
    if (!referenceLocale) return
    setImporting(true)
    setFeedback({})
    try {
      const pages = await api<Page<ContentEntry>>(`/content/page${query({ key: 'home', locale: referenceLocale })}`)
      const home = pages.items?.find((item) => item.key === 'home')
      if (!home) {
        setFeedback({ status: '请先在默认语言下保存首页模块。' })
        return
      }
      const draft = await api<Draft>(`/content/${encodeURIComponent(home.id)}/drafts/${encodeURIComponent(referenceLocale)}`)
      const known = new Set(items.map(({ id }) => id))
      const modules = (draft.payload.modules ?? []).filter(({ id }) => !known.has(id))
      if (!modules.length) {
        setFeedback({ status: '首页没有新的模块可加入。' })
        return
      }
      change([...items, ...modules.map(({ id, type, sortOrder, enabled }) => ({
        id, type, sortOrder, enabled, title: '', body: '', assetId: '', mobileAssetId: '', linkLabel: '', href: '', items: [],
      }))])
      setFeedback({ status: `已加入 ${modules.length} 个模块。保存并发布后生效。` })
    } catch (error) {
      setFeedback({ error: messageFor(error) })
    } finally {
      setImporting(false)
    }
  }

  /**
   * 将单个模块的变更应用到当前列表。
   * @param item 改动后的模块。
   * @returns {void} 无返回值。
   */
  function update(item: Module): void {
    change(items.map((entry) => entry.id === item.id ? item : entry))
  }

  /**
   * 更新模块中的一个条目。
   * @param module 条目所属模块。
   * @param index 条目下标。
   * @param item 更新后的条目。
   * @returns {void} 无返回值。
   */
  function updateItem(module: Module, index: number, item: ModuleItem): void {
    update({ ...module, items: (module.items ?? []).map((entry, position) => position === index ? item : entry) })
  }

  return <section className="subpanel stack">
    <div className="block-header"><h3>{global ? '全站首页模块顺序' : '页面模块'}</h3></div>
    {global && <>
      <p className="muted">加入默认语言首页的模块后，可按同一模块编号调整各语言的启停与顺序。</p>
      <div><button type="button" disabled={!referenceLocale || importing} onClick={() => void importHome()}>{importing ? '正在读取首页…' : '加入首页模块'}</button></div>
      <Feedback {...feedback} />
    </>}
    <div className="filter-row">
      <label className="field compact"><span className="label">模块类型</span><select value={type} onChange={(event) => setType(event.target.value)}>{Object.entries(moduleLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <Field label="模块编号" value={moduleId} placeholder={global ? '填写已有首页模块编号' : '留空时自动生成'} onChange={(event) => setModuleId(event.target.value.trim())} />
      <button type="button" disabled={(global || moduleId !== '') && !validModuleId} onClick={() => {
        change([...items, {
          id: moduleId || crypto.randomUUID(), type, title: '', body: '', assetId: '', mobileAssetId: '', linkLabel: '',
          href: '', enabled: true, sortOrder: (items.at(-1)?.sortOrder ?? 0) + 10, items: [],
        }])
        setModuleId('')
      }}>{global ? '添加规则' : '添加模块'}</button>
    </div>
    {items.map((item, index) => <details key={item.id} className="subpanel">
      <summary>{moduleLabels[item.type] || item.type}{item.title && ` · ${item.title}`}{!item.enabled && ' · 已停用'}</summary>
      <div className="stack module-body">
        <small>模块编号 {item.id}</small>
        <div className="action-row">
          <label className="check"><input type="checkbox" checked={item.enabled} onChange={(event) => update({ ...item, enabled: event.target.checked })} />启用此模块</label>
          <button type="button" disabled={index === 0} onClick={() => change(move(items, index, -1))}>上移</button>
          <button type="button" disabled={index === items.length - 1} onClick={() => change(move(items, index, 1))}>下移</button>
          <button type="button" className="danger" onClick={() => change(items.filter((entry) => entry.id !== item.id))}>移除模块</button>
        </div>
        {!global && <>
          <Field label="模块标题" value={item.title ?? ''} onChange={(event) => update({ ...item, title: event.target.value })} />
          <TextArea label="模块说明" rows={3} value={item.body ?? ''} onChange={(event) => update({ ...item, body: event.target.value })} />
          <div className="grid-fields">
            <Field label="按钮文字" value={item.linkLabel ?? ''} onChange={(event) => update({ ...item, linkLabel: event.target.value })} />
            <Field label="按钮地址" value={item.href ?? ''} onChange={(event) => update({ ...item, href: event.target.value })} />
          </div>
          <AssetField label="模块图片" value={item.assetId ?? ''} session={session} change={(assetId) => update({ ...item, assetId })} />
          {item.type === 'banner' && <AssetField label="移动端图片" value={item.mobileAssetId ?? ''} session={session} change={(mobileAssetId) => update({ ...item, mobileAssetId })} />}
          {(item.items ?? []).map((entry, itemIndex) => <fieldset key={itemIndex} className="subpanel stack">
            <legend>模块条目 {itemIndex + 1}</legend>
            <div className="grid-fields">
              <Field label="条目标题" value={entry.title} onChange={(event) => updateItem(item, itemIndex, { ...entry, title: event.target.value })} />
              <Field label="条目链接" value={entry.href} onChange={(event) => updateItem(item, itemIndex, { ...entry, href: event.target.value })} />
              <Field label="关联内容编号" value={entry.contentId} onChange={(event) => updateItem(item, itemIndex, { ...entry, contentId: event.target.value })} />
            </div>
            <TextArea label="条目说明" rows={3} value={entry.body} onChange={(event) => updateItem(item, itemIndex, { ...entry, body: event.target.value })} />
            <AssetField label="条目图片" value={entry.assetId ?? ''} session={session} change={(assetId) => updateItem(item, itemIndex, { ...entry, assetId })} />
            <div><button type="button" onClick={() => update({ ...item, items: (item.items ?? []).filter((_, position) => position !== itemIndex) })}>移除此条目</button></div>
          </fieldset>)}
          <div><button type="button" onClick={() => update({ ...item, items: [...(item.items ?? []), emptyItem] })}>添加条目</button></div>
        </>}
      </div>
    </details>)}
  </section>
}

/**
 * 编辑不同内容类型的专用业务字段与品牌媒体。
 * @param props 内容类型、草稿、会话和最新草稿更新函数。
 * @returns 业务字段区，不适用时为空。
 */
export function BusinessFields({ kind, value, session, change }: {
  kind: ContentKind; value: Payload; session: Session; change: (value: Payload) => void
}) {
  const labels = contentFieldLabels[kind]
  if (!labels) return null
  return <section className="subpanel stack">
    <h3>{kind === 'site_config' ? '品牌与公共信息' : '业务信息'}</h3>
    <div className="grid-fields">{Object.entries(labels).map(([name, label]) => (
      <Field key={name} name={`fields.${name}`} label={label} value={value.fields[name] ?? ''} onChange={(event) => change({ ...value, fields: { ...value.fields, [name]: event.target.value } })} />
    ))}</div>
    {kind === 'product' && <div className="action-row">
      <label className="check"><input type="checkbox" checked={value.fields.showPrice !== 'false'} onChange={(event) => change({ ...value, fields: { ...value.fields, showPrice: String(event.target.checked) } })} />展示参考价格</label>
      <label className="check"><input type="checkbox" checked={value.fields.showSla !== 'false'} onChange={(event) => change({ ...value, fields: { ...value.fields, showSla: String(event.target.checked) } })} />展示服务标准</label>
    </div>}
    {kind === 'site_config' && <TextArea label="其他联系信息" rows={3} value={value.fields.contacts ?? ''} hint="每行填写一条地区、地址或联系说明。" onChange={(event) => change({ ...value, fields: { ...value.fields, contacts: event.target.value } })} />}
    {kind === 'site_config' && <div className="grid-fields">
      <AssetField label="企业标志" value={value.fields.logoId ?? ''} session={session} change={(logoId) => change({ ...value, fields: { ...value.fields, logoId } })} />
      <AssetField label="网站图标" value={value.fields.faviconId ?? ''} session={session} change={(faviconId) => change({ ...value, fields: { ...value.fields, faviconId } })} />
      <AssetField label="企业微信二维码" value={value.fields.contactQrId ?? ''} session={session} change={(contactQrId) => change({ ...value, fields: { ...value.fields, contactQrId } })} />
    </div>}
  </section>
}
