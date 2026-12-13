/**
 * 内容编辑器的媒体、品牌、模块和导航字段。
 */
import { useEffect, useId, useRef, useState } from 'react'
import { adminApiPath, api, messageFor, query } from '../api'
import { siteSections } from '../model'
import type { ContactEntry, ContentEntry, ContentKind, Draft, Media, Module, ModuleItem, NavigationItem, Page, Payload, Session } from '../model'
import { SelectField } from '../select'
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
const moduleOptions = Object.entries(moduleLabels).map(([value, label]) => ({ value, label }))
const navigationTargetOptions = [{ value: '_self', label: '当前窗口' }, { value: '_blank', label: '新窗口' }]
const imageAssetId = /^[A-Z2-7]{26}$/
const imageAltDelimiters = /[\][\r\n]+/g

/**
 * 编辑正文格式源码，支持安全的段落、标题、列表、粗体、链接和站内媒体。
 * @param props 正文、错误提示、媒体会话和变更回调。
 * @returns 带格式按钮的正文编辑器。
 */
export function BodyEditor({ value, error, session, change }: { value: string; error?: string; session: Session; change: (value: string) => void }) {
  const input = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLFieldSetElement>(null)
  const [image, setImage] = useState<{ id: string; alt: string; start: number; end: number } | null>(null)
  const [imageError, setImageError] = useState('')
  const imagePanel = useId()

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

  /**
   * 保留编辑区当前选区，使用选中的文字填充替代文本。
   * @returns {void} 无返回值。
   */
  function startImage(): void {
    if (!input.current) return
    const { selectionStart: start, selectionEnd: end } = input.current
    setImageError('')
    setImage({ id: '', alt: value.slice(start, end).replace(imageAltDelimiters, ' ').trim().slice(0, 300), start, end })
    requestAnimationFrame(() => picker.current?.focus())
  }

  /**
   * 将经过选择的站内图片作为独立正文块插入并恢复编辑位置。
   * @returns {void} 无返回值。
   */
  function insertImage(): void {
    if (!image || !imageAssetId.test(image.id)) return
    const before = value.slice(0, image.start)
    const after = value.slice(image.end)
    const prefix = before && !before.endsWith('\n\n') ? '\n\n' : ''
    const suffix = after.startsWith('\n\n') ? '' : '\n\n'
    const alt = image.alt.replace(imageAltDelimiters, ' ').trim()
    const fragment = `${prefix}![${alt}](/media/${image.id})${suffix}`
    const updated = before + fragment + after
    if (updated.length > 30000) {
      setImageError('正文最多 30000 字符，请缩短正文后再插入图片。')
      return
    }
    change(updated)
    setImage(null)
    requestAnimationFrame(() => {
      input.current?.focus()
      input.current?.setSelectionRange(before.length + fragment.length, before.length + fragment.length)
    })
  }

  return <div className="workspace-body-editor">
    <div className="action-row workspace-format-toolbar" role="group" aria-label="正文格式">
      <button type="button" disabled={Boolean(image)} onClick={() => insert('heading')}>插入标题</button>
      <button type="button" disabled={Boolean(image)} onClick={() => insert('list')}>插入列表</button>
      <button type="button" disabled={Boolean(image)} onClick={() => insert('bold')}>加粗</button>
      <button type="button" disabled={Boolean(image)} onClick={() => insert('link')}>插入链接</button>
      <button type="button" aria-expanded={Boolean(image)} aria-controls={image ? imagePanel : undefined} onClick={startImage} disabled={Boolean(image)}>插入图片</button>
    </div>
    {image && <fieldset id={imagePanel} ref={picker} className="subpanel stack" tabIndex={-1}>
      <legend>正文图片</legend>
      <AssetField label="正文图片" value={image.id} alt={image.alt} session={session} change={(id) => setImage((current) => current && { ...current, id })} />
      <Field label="正文图片替代文本" value={image.alt} maxLength={300} onChange={(event) => {
        const alt = event.target.value
        setImage((current) => current && { ...current, alt })
      }} />
      <Feedback error={imageError} />
      <div className="action-row">
        <button type="button" onClick={insertImage} disabled={!imageAssetId.test(image.id)}>插入到正文</button>
        <button type="button" onClick={() => { setImage(null); requestAnimationFrame(() => input.current?.focus()) }}>取消插入</button>
      </div>
    </fieldset>}
    <TextArea ref={input} label="正文" name="body" rows={8} maxLength={30000} value={value} error={error} readOnly={Boolean(image)}
      hint="用空行分隔段落。请从媒体库选择或上传正文图片。" onChange={(event) => change(event.target.value)} />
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
  return <div className="stack workspace-media-library">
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
 * @param props 当前编号、内容上下文、字段错误和更新回调。
 * @returns 图片选择控件。
 */
export function AssetField({ label, value, alt, session, error: fieldError, change }: {
  label: string; value: string; alt?: string; session: Session; error?: string; change: (value: string) => void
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
    <Field label={label} value={value} hint="可从媒体库选择或填入已有图片的资源编号。" error={fieldError} maxLength={64} disabled={busy} onChange={(event) => change(event.target.value)} />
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
 * @param props 当前栏目、是否编辑全站设置、校验提示和更新回调。
 * @returns 栏目编辑表单。
 */
export function NavigationFields({ value, global, error, change }: {
  value: NavigationItem[]; global: boolean; error?: string; change: (value: NavigationItem[]) => void
}) {
  const [showDefaults, setShowDefaults] = useState(false)
  const sectionId = useId()
  const defaults = Object.entries(siteSections).map(([key, label], index) => ({
    key, label: global ? label : '', href: key === 'home' ? '/' : `/${key}`, target: '_self', enabled: true, sortOrder: (index + 1) * 10,
  }))
  let items = value.length ? [...value].sort((a, b) => a.sortOrder - b.sortOrder) : []
  if (!items.length && showDefaults) items = defaults

  return <section className="subpanel stack" aria-labelledby={sectionId} aria-describedby={error ? `${sectionId}-error` : undefined} aria-invalid={Boolean(error)} tabIndex={error ? -1 : undefined}>
    <div className="block-header"><h3 id={sectionId}>{global ? '全站栏目' : '当前语言导航'}</h3>
      {!items.length && <button type="button" onClick={() => { setShowDefaults(true); change(defaults) }}>载入预设栏目</button>}
    </div>
    <p className="muted">{global ? '关闭栏目会影响公开导航、路由、关联入口和对应表单。' : '保留空标题时使用站点默认栏目名称。'}</p>
    {error && <small className="field-error" id={`${sectionId}-error`}>{error}</small>}
    {items.map((item, index) => <fieldset key={item.key} className="subpanel stack">
      <legend>{siteSections[item.key as keyof typeof siteSections] || item.key}</legend>
      {global ? <div className="action-row">
        <label className="check"><input type="checkbox" checked={item.enabled} onChange={(event) => change(items.map((entry) => entry.key === item.key ? { ...entry, enabled: event.target.checked } : entry))} />启用栏目</label>
        <button type="button" disabled={index === 0} onClick={() => change(move(items, index, -1))}>上移</button>
        <button type="button" disabled={index === items.length - 1} onClick={() => change(move(items, index, 1))}>下移</button>
      </div> : <div className="grid-fields">
        <Field label="导航名称" value={item.label} onChange={(event) => change(items.map((entry) => entry.key === item.key ? { ...entry, label: event.target.value } : entry))} />
        <Field label="链接地址" value={item.href} placeholder="/ 或 https://…" onChange={(event) => change(items.map((entry) => entry.key === item.key ? { ...entry, href: event.target.value } : entry))} />
        <SelectField label="打开方式" value={item.target || '_self'} options={navigationTargetOptions}
          onValueChange={(target) => change(items.map((entry) => entry.key === item.key ? { ...entry, target } : entry))} />
      </div>}
    </fieldset>)}
  </section>
}

const emptyItem: ModuleItem = { title: '', body: '', assetId: '', href: '', contentId: '' }

/**
 * 列出页面模块并编辑各模块的内容、资源及顺序。
 * @param props 当前模块、会话、全局模式、校验提示及变更回调。
 * @returns 可对模块和条目进行调整的表单。
 */
export function ModuleFields({ value, global, referenceLocale, session, errors, change }: {
  value: Module[]; global?: boolean; referenceLocale?: string; session: Session; errors: Record<string, string>; change: (value: Module[]) => void
}) {
  const items = [...value].sort((a, b) => a.sortOrder - b.sortOrder)
  const sectionId = useId()
  const moduleError = errors.modules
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

  return <section className="subpanel stack" aria-labelledby={sectionId} aria-describedby={moduleError ? `${sectionId}-error` : undefined} aria-invalid={Boolean(moduleError)} tabIndex={moduleError ? -1 : undefined}>
    <div className="block-header"><h3 id={sectionId}>{global ? '全站首页模块顺序' : '页面模块'}</h3></div>
    {moduleError && <small className="field-error" id={`${sectionId}-error`}>{moduleError}</small>}
    {global && <>
      <p className="muted">加入默认语言首页的模块后，可按同一模块编号调整各语言的启停与顺序。</p>
      <div><button type="button" disabled={!referenceLocale || importing} onClick={() => void importHome()}>{importing ? '正在读取首页…' : '加入首页模块'}</button></div>
      <Feedback {...feedback} />
    </>}
    <div className="filter-row workspace-module-toolbar">
      <SelectField label="模块类型" className="compact" value={type} options={moduleOptions} onValueChange={setType} />
      <Field label="模块编号" value={moduleId} placeholder={global ? '填写已有首页模块编号' : '留空时自动生成'} onChange={(event) => setModuleId(event.target.value.trim())} />
      <button type="button" disabled={(global || moduleId !== '') && !validModuleId} onClick={() => {
        change([...items, {
          id: moduleId || crypto.randomUUID(), type, title: '', body: '', assetId: '', mobileAssetId: '', linkLabel: '',
          href: '', enabled: true, sortOrder: (items.at(-1)?.sortOrder ?? 0) + 10, items: [],
        }])
        setModuleId('')
      }}>{global ? '添加规则' : '添加模块'}</button>
    </div>
    {items.map((item, index) => {
      const path = `modules.${value.indexOf(item)}`
      return <details key={item.id} className="subpanel workspace-disclosure">
        <summary>
          <span>{moduleLabels[item.type] || item.type}{item.title && ` · ${item.title}`}</span>
          {!item.enabled && <span className="badge workspace-status" data-status="unpublished">已停用</span>}
        </summary>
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
            <AssetField label="模块图片" value={item.assetId ?? ''} session={session} error={errors[`${path}.assetId`]} change={(assetId) => update({ ...item, assetId })} />
            {item.type === 'banner' && <AssetField label="移动端图片" value={item.mobileAssetId ?? ''} session={session} error={errors[`${path}.mobileAssetId`]} change={(mobileAssetId) => update({ ...item, mobileAssetId })} />}
            {(item.items ?? []).map((entry, itemIndex) => <fieldset key={itemIndex} className="subpanel stack">
              <legend>模块条目 {itemIndex + 1}</legend>
              <div className="grid-fields">
                <Field label="条目标题" value={entry.title} onChange={(event) => updateItem(item, itemIndex, { ...entry, title: event.target.value })} />
                <Field label="条目链接" value={entry.href} onChange={(event) => updateItem(item, itemIndex, { ...entry, href: event.target.value })} />
                <Field label="关联内容编号" value={entry.contentId} onChange={(event) => updateItem(item, itemIndex, { ...entry, contentId: event.target.value })} />
              </div>
              <TextArea label="条目说明" rows={3} value={entry.body} onChange={(event) => updateItem(item, itemIndex, { ...entry, body: event.target.value })} />
              <AssetField label="条目图片" value={entry.assetId ?? ''} session={session} error={errors[`${path}.items.${itemIndex}.assetId`]} change={(assetId) => updateItem(item, itemIndex, { ...entry, assetId })} />
              <div><button type="button" onClick={() => update({ ...item, items: (item.items ?? []).filter((_, position) => position !== itemIndex) })}>移除此条目</button></div>
            </fieldset>)}
            <div><button type="button" onClick={() => update({ ...item, items: [...(item.items ?? []), emptyItem] })}>添加条目</button></div>
          </>}
        </div>
      </details>
    })}
  </section>
}

/**
 * 按列表顺序维护可在官网联系页展示的联系人、地址链接与二维码。
 * @param props 联系方式、会话、字段错误及变更回调。
 * @returns 可增删排序的联系信息表单。
 */
function ContactFields({ value, session, errors, change }: {
  value: ContactEntry[]; session: Session; errors: Record<string, string>; change: (contacts: ContactEntry[]) => void
}) {
  const [keys, setKeys] = useState(() => value.map((_contact, index) => index))
  const nextKey = useRef(value.length)
  const sectionId = useId()
  const groupError = errors.contacts

  /**
   * 把当前位置的联系方式更新为最新字段值。
   * @param index 联系方式在当前列表中的位置。
   * @param contact 编辑后的联系方式。
   * @returns {void} 无返回值。
   */
  function update(index: number, contact: ContactEntry): void {
    change(value.map((entry, position) => position === index ? contact : entry))
  }

  /**
   * 交换两条联系方式，保持对应的媒体控件状态随条目一起移动。
   * @param index 正在移动的联系方式位置。
   * @param offset 相邻的目标位置偏移。
   * @returns {void} 无返回值。
   */
  function reorder(index: number, offset: -1 | 1): void {
    const position = index + offset
    const contacts = [...value]
    const nextKeys = [...keys]
    const contact = contacts[index]
    const key = nextKeys[index]
    contacts[index] = contacts[position]
    nextKeys[index] = nextKeys[position]
    contacts[position] = contact
    nextKeys[position] = key
    setKeys(nextKeys)
    change(contacts)
  }

  return <section className="subpanel stack" aria-labelledby={sectionId} aria-describedby={groupError ? `${sectionId}-error` : undefined} aria-invalid={Boolean(groupError)} tabIndex={groupError ? -1 : undefined}>
    <div className="block-header"><h3 id={sectionId}>联系地址与人员</h3>
      <button type="button" disabled={value.length >= 20} onClick={() => {
        setKeys([...keys, nextKey.current])
        nextKey.current += 1
        change([...value, {}])
      }}>添加联系方式</button>
    </div>
    {groupError && <small className="field-error" id={`${sectionId}-error`}>{groupError}</small>}
    {value.map((contact, index) => {
      const path = `contacts.${index}`
      return <fieldset key={keys[index]} className="subpanel stack">
        <legend>联系方式 {index + 1}</legend>
        <div className="grid-fields">
          <Field label="联系人或部门" name={`${path}.name`} maxLength={120} value={contact.name ?? ''} error={errors[`${path}.name`]} onChange={(event) => update(index, { ...contact, name: event.target.value })} />
          <Field label="国家或地区" name={`${path}.region`} maxLength={100} value={contact.region ?? ''} error={errors[`${path}.region`]} onChange={(event) => update(index, { ...contact, region: event.target.value })} />
          <Field label="联系电话" name={`${path}.phone`} type="tel" maxLength={80} value={contact.phone ?? ''} error={errors[`${path}.phone`]} onChange={(event) => update(index, { ...contact, phone: event.target.value })} />
          <Field label="联系邮箱" name={`${path}.email`} type="email" maxLength={254} value={contact.email ?? ''} error={errors[`${path}.email`]} onChange={(event) => update(index, { ...contact, email: event.target.value })} />
          <Field label="办公地址" name={`${path}.address`} maxLength={300} value={contact.address ?? ''} error={errors[`${path}.address`]} onChange={(event) => update(index, { ...contact, address: event.target.value })} />
          <Field label="地址跳转链接" name={`${path}.mapUrl`} maxLength={1000} placeholder="https://…" value={contact.mapUrl ?? ''} error={errors[`${path}.mapUrl`]} onChange={(event) => update(index, { ...contact, mapUrl: event.target.value })} />
        </div>
        <AssetField label="联系二维码" value={contact.qrId ?? ''} session={session} error={errors[`${path}.qrId`]} change={(qrId) => update(index, { ...contact, qrId })} />
        <div className="action-row">
          <button type="button" disabled={index === 0} onClick={() => reorder(index, -1)}>上移</button>
          <button type="button" disabled={index === value.length - 1} onClick={() => reorder(index, 1)}>下移</button>
          <button type="button" className="danger" onClick={() => {
            setKeys(keys.filter((_key, position) => position !== index))
            change(value.filter((_entry, position) => position !== index))
          }}>移除联系方式</button>
        </div>
      </fieldset>
    })}
  </section>
}

/**
 * 编辑不同内容类型的专用业务字段与品牌媒体。
 * @param props 内容类型、草稿、会话、字段错误和最新草稿更新函数。
 * @returns 业务字段区，不适用时为空。
 */
export function BusinessFields({ kind, value, session, errors, change }: {
  kind: ContentKind; value: Payload; session: Session; errors: Record<string, string>; change: (value: Payload) => void
}) {
  const labels = contentFieldLabels[kind]
  if (!labels) return null
  return <section className="subpanel stack">
    <h3>{kind === 'site_config' ? '品牌与公共信息' : '业务信息'}</h3>
    <div className="grid-fields">{Object.entries(labels).map(([name, label]) => (
      <Field key={name} name={`fields.${name}`} label={label} value={value.fields[name] ?? ''} error={errors[`fields.${name}`]}
        onChange={(event) => change({ ...value, fields: { ...value.fields, [name]: event.target.value } })} />
    ))}</div>
    {kind === 'product' && <div className="action-row">
      <label className="check"><input type="checkbox" checked={value.fields.showPrice !== 'false'} onChange={(event) => change({ ...value, fields: { ...value.fields, showPrice: String(event.target.checked) } })} />展示参考价格</label>
      <label className="check"><input type="checkbox" checked={value.fields.showSla !== 'false'} onChange={(event) => change({ ...value, fields: { ...value.fields, showSla: String(event.target.checked) } })} />展示服务标准</label>
    </div>}
    {kind === 'site_config' && <>
      <TextArea label="其他联系信息" name="fields.contacts" rows={3} value={value.fields.contacts ?? ''} error={errors['fields.contacts']} hint="每行填写一条地区、地址或联系说明。" onChange={(event) => change({ ...value, fields: { ...value.fields, contacts: event.target.value } })} />
      <div className="grid-fields">
        <AssetField label="企业标志" value={value.fields.logoId ?? ''} session={session} error={errors['fields.logoId']} change={(logoId) => change({ ...value, fields: { ...value.fields, logoId } })} />
        <AssetField label="网站图标" value={value.fields.faviconId ?? ''} session={session} error={errors['fields.faviconId']} change={(faviconId) => change({ ...value, fields: { ...value.fields, faviconId } })} />
        <AssetField label="企业微信二维码" value={value.fields.contactQrId ?? ''} session={session} error={errors['fields.contactQrId']} change={(contactQrId) => change({ ...value, fields: { ...value.fields, contactQrId } })} />
      </div>
      <ContactFields value={value.contacts ?? []} session={session} errors={errors} change={(contacts) => change({ ...value, contacts })} />
    </>}
  </section>
}
