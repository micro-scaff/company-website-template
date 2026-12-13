/**
 * 后台内容列表、站点入口及分语言草稿的编辑与发布流程。
 */
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api, ApiError, messageFor, query } from '../api'
import { contentKinds, emptyPayload, fixedPages, siteSections, statusNames } from '../model'
import type { ContentEntry, ContentKind, Draft, Language, Languages, Page, Payload, Publication, Session } from '../model'
import { followLink } from '../navigation'
import { SelectField } from '../select'
import { Feedback, Field, Pagination, TableRegion, TextArea } from '../ui'
import { timestamp, useLoad } from '../resources'
import { useConfirmation } from '../use-confirmation'
import { AssetField, BodyEditor, BusinessFields, ModuleFields, NavigationFields } from './content-fields'
import './workspace.css'

type EditorProps = {
  kind: ContentKind
  id: string
  requestedLocale: string | null
  session: Session
  navigate: (path: string) => void
  setDirty: (dirty: boolean) => void
}

const initialFilters = { q: '', locale: '', status: '' }
const fixedPageOptions = Object.entries(fixedPages).map(([value, label]) => ({ value, label }))
const contentStatusOptions = [
  { value: '', label: '全部状态' }, { value: 'empty', label: '未录入' }, { value: 'draft', label: '草稿' },
  { value: 'published', label: '已发布' }, { value: 'changed', label: '有未发布修改' }, { value: 'unpublished', label: '已下架' },
]

/**
 * 建立稳定的后台内容详情路径。
 * @param kind 当前内容类型。
 * @param id 内容编号。
 * @param locale 当前草稿语言。
 * @returns 详情页相对地址。
 */
function editPath(kind: ContentKind, id: string, locale: string): string {
  return `/admin/content/${kind}/${encodeURIComponent(id)}?locale=${encodeURIComponent(locale)}`
}

/**
 * 返回用于后台内容编辑的语言列表。
 * @param data 运行语言与默认设置。
 * @param kind 内容类型。
 * @returns 可供选择的语言项。
 */
function editorLanguages(data: Languages, kind: ContentKind): Language[] {
  const items = (data.languages ?? []).filter(({ code }) => code !== 'und')
  if (kind !== 'site_config') return items
  return [...items, { code: 'und', displayName: '共用配置', enabled: false, sortOrder: 0, direction: 'ltr' }]
}

/**
 * 稿件语言可以尚未启用，选项需说明状态并保留可选。
 * @param languages 当前页面可以编辑的语言。
 * @returns 下拉框的语言选项。
 */
function languageOptions(languages: readonly Language[]) {
  return languages.map(({ code, displayName, enabled }) => ({
    value: code,
    label: enabled || code === 'und' ? displayName : `${displayName}（未启用）`,
  }))
}

/**
 * 返回首选编辑语言。空站尚无默认语言时优先支持已登记的停用语言。
 * @param data 后台语言列表与默认语言。
 * @returns 当前可用于草稿的语言标识。
 */
function preferredEditingLocale(data?: Languages): string {
  return data?.defaultLocale || data?.languages?.find(({ code }) => code !== 'und')?.code || ''
}

/**
 * 根据内容类型和关键词加载可编辑内容，展示每种语言的在线状态。
 * @param props 内容类型、会话及应用内导航方法。
 * @returns 内容查询页面。
 */
export function ContentList({ kind, session, navigate }: {
  kind: ContentKind; session: Session; navigate: (path: string) => void
}) {
  const languages = useLoad<Languages>('/languages')
  const [draft, setDraft] = useState(initialFilters)
  const [filter, setFilter] = useState(initialFilters)
  const [page, setPage] = useState(1)
  const [fixedKey, setFixedKey] = useState(kind === 'ui_dictionary' ? 'default' : 'home')
  const [creating, setCreating] = useState(false)
  const [actionError, setActionError] = useState('')
  const initialLocale = preferredEditingLocale(languages.data)
  const locale = filter.locale || initialLocale
  const editingLocale = draft.locale || initialLocale
  const list = useLoad<Page<ContentEntry>>(locale ? `/content/${kind}${query({ ...filter, locale, page })}` : null)
  const canCreate = session.capabilities.includes('content.write')

  /**
   * 创建新内容或打开当前固定页面。
   * @param event 创建表单提交事件。
   * @returns 进入详情页或显示错误后完成。
   */
  async function create(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (creating || !editingLocale) return
    setCreating(true)
    setActionError('')
    try {
      const key = kind === 'page' || kind === 'ui_dictionary' ? fixedKey : ''
      const existing = key ? await api<Page<ContentEntry>>(`/content/${kind}${query({ locale: editingLocale, key })}`) : undefined
      const matching = existing?.items?.find((item) => item.key === key)
      const item = matching ?? await api<{ id: string }>(`/content/${kind}`, {
        method: 'POST', body: JSON.stringify(key ? { key } : {}),
      }, session.csrfToken)
      navigate(editPath(kind, item.id, editingLocale))
    } catch (error) {
      setActionError(messageFor(error))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="admin-page workspace-flow">
      <Feedback error={languages.error} retry={languages.reload} />
      {languages.data && !locale && <p className="empty">请先登记至少一种语言，以便准备草稿。</p>}
      <section className="panel workspace-toolbar" aria-labelledby="content-filter-heading">
        <div className="workspace-heading">
          <h2 id="content-filter-heading">内容筛选</h2>
          {canCreate && <form className="workspace-create" onSubmit={create}>
            {kind === 'page' && <SelectField className="compact" label="固定页面" value={fixedKey} options={fixedPageOptions} onValueChange={setFixedKey} disabled={creating} />}
            <button type="submit" className="primary" disabled={creating || !editingLocale}>{creating ? '正在打开…' : kind === 'page' || kind === 'ui_dictionary' ? '编辑固定内容' : `新增${contentKinds[kind]}`}</button>
          </form>}
        </div>
        <form className="filter-row workspace-filters" onSubmit={(event) => { event.preventDefault(); setPage(1); setFilter(draft) }}>
          <Field label="搜索标题" type="search" placeholder="输入标题关键词" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} />
          <SelectField className="compact" label="语言" disabled={!editingLocale || creating} value={editingLocale}
            options={languages.data ? languageOptions(editorLanguages(languages.data, kind)) : []}
            onValueChange={(value) => setDraft({ ...draft, locale: value })} />
          <SelectField className="compact" label="状态" value={draft.status} options={contentStatusOptions} onValueChange={(value) => setDraft({ ...draft, status: value })} />
          <div className="workspace-filter-actions">
            <button type="submit">查询</button>
            <button type="button" className="quiet" onClick={() => { setDraft(initialFilters); setFilter(initialFilters); setPage(1) }}>清空筛选</button>
          </div>
        </form>
        <Feedback error={actionError} />
      </section>
      <section className="panel workspace-records" aria-label="内容结果">
        <Feedback error={list.error} retry={list.reload} status={list.pending ? '正在读取内容…' : undefined} />
        {list.data && (list.data.items?.length ? <>
          <TableRegion label={`${contentKinds[kind]}列表`}><table>
            <thead><tr><th>内容名称</th><th>语言</th><th>状态</th><th>最近更新（UTC）</th><th>操作</th></tr></thead>
            <tbody>{list.data.items.map((item) => <tr key={item.id}>
              <td>{item.title || fixedPages[item.key as keyof typeof fixedPages] || item.key || '未命名内容'}</td>
              <td>{languages.data?.languages?.find((language) => language.code === item.locale)?.displayName || item.locale}</td>
              <td><span className="badge workspace-status" data-status={item.status}>{statusNames[item.status] || '未录入'}</span></td>
              <td className="workspace-numeric">{timestamp(item.updatedAt?.startsWith('0001') ? '' : item.updatedAt)}</td>
              <td><a className="workspace-row-link" href={editPath(kind, item.id, item.locale || locale)} onClick={(event) => followLink(event, navigate)}>编辑内容</a></td>
            </tr>)}</tbody>
          </table></TableRegion>
          <div className="workspace-record-footer"><Pagination result={list.data} change={setPage} /></div>
        </> : <p className="empty">{filter.q || filter.status ? '没有匹配内容，可清空筛选后查看。' : '此语言没有已录入内容，可从上方开始编辑。'}</p>)}
      </section>
    </div>
  )
}

/**
 * 提供站点共用栏目、分语种品牌与联系信息、首页模块的编辑入口。
 * @param props 当前会话及工作台导航回调。
 * @returns 站点配置入口。
 */
export function SitePage({ session, navigate }: Pick<EditorProps, 'session' | 'navigate' | 'setDirty'>) {
  const languages = useLoad<Languages>('/languages')
  const [chosenLocale, setLocale] = useState('')
  const [editing, setEditing] = useState('')
  const [error, setError] = useState('')
  const locale = chosenLocale || preferredEditingLocale(languages.data)

  /**
   * 查找配置类型的固定内容编号并进入对应编辑页面。
   * @param kind 内容类型。
   * @param key 固定内容键。
   * @param language 编辑语言。
   * @returns 跳转完成时结束。
   */
  async function open(kind: ContentKind, key: string, language: string): Promise<void> {
    setEditing(key)
    setError('')
    try {
      const listing = await api<Page<ContentEntry>>(`/content/${kind}${query({ key, locale: language })}`)
      const existing = listing.items?.find((item) => item.key === key)
      const entry = existing ?? await api<{ id: string }>(`/content/${kind}`, {
        method: 'POST', body: JSON.stringify({ key }),
      }, session.csrfToken)
      navigate(editPath(kind, entry.id, language))
    } catch (failure) {
      setError(messageFor(failure))
    } finally {
      setEditing('')
    }
  }

  return <div className="admin-page workspace-flow">
    <Feedback error={languages.error} retry={languages.reload} status={languages.pending ? '正在读取语言…' : undefined} />
    <Feedback error={error} />
    {languages.data && <>
      <section className="panel site-language-bar" aria-label="配置语言">
        <div className="site-language-summary">
          <h2>站点内容</h2>
          <p>{locale ? '品牌和首页按所选语言编辑。全站栏目适用于所有语言。' : '请先在语言管理中登记站点语言。'}</p>
        </div>
        <SelectField label="内容语言" disabled={!locale || Boolean(editing)} value={locale}
          options={languageOptions(editorLanguages(languages.data, 'page'))} onValueChange={setLocale} />
      </section>
      <div className="site-action-grid">
        <section className="panel site-action-card">
          <div className="site-card-header"><span className="site-card-icon site-card-icon--brand" aria-hidden="true" /><span className="site-card-scope">当前语言</span></div>
          <div><h2>品牌、导航与页脚</h2><p>维护企业标志、站点配色、导航、联系方式和版权。</p></div>
          <button className="site-card-action" type="button" disabled={!locale || Boolean(editing)} onClick={() => void open('site_config', 'site', locale)}>{editing === 'site' ? '正在打开…' : '编辑品牌与公共信息'}</button>
        </section>
        <section className="panel site-action-card">
          <div className="site-card-header"><span className="site-card-icon site-card-icon--home" aria-hidden="true" /><span className="site-card-scope">当前语言</span></div>
          <div><h2>首页</h2><p>维护首页横幅、业务介绍、服务流程和咨询入口。</p></div>
          <button className="site-card-action" type="button" disabled={!locale || Boolean(editing)} onClick={() => void open('page', 'home', locale)}>{editing === 'home' ? '正在打开…' : '编辑首页'}</button>
        </section>
        <section className="panel site-action-card">
          <div className="site-card-header"><span className="site-card-icon site-card-icon--layout" aria-hidden="true" /><span className="site-card-scope site-card-scope--global">全部语言</span></div>
          <div><h2>全站栏目与顺序</h2><p>启停预设栏目，调整导航和首页模块的显示顺序。</p></div>
          <button className="site-card-action" type="button" disabled={Boolean(editing)} onClick={() => void open('site_config', 'global', 'und')}>{editing === 'global' ? '正在打开…' : '编辑全站栏目'}</button>
        </section>
      </div>
    </>}
  </div>
}

/**
 * 展开词典结构，将嵌套 JSON 文案和点分隔键统一为可编辑表单。
 * @param data 来自服务端的词典对象。
 * @param prefix 当前嵌套路径。
 * @returns 键到文本的扁平映射。
 */
function flattenDictionary(data: Record<string, unknown>, prefix = ''): Record<string, string> {
  const result = Object.create(null) as Record<string, string>
  for (const [key, value] of Object.entries(data)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (typeof value === 'string') result[path] = value
    else if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenDictionary(value as Record<string, unknown>, path))
    }
  }
  return result
}

/**
 * 把缺失字段、数组和旧版本词典还原为稳定的编辑状态。
 * @param draft 服务端草稿响应。
 * @returns 草稿编辑表单初始数据。
 */
function draftValues(draft: Draft): Payload {
  const saved = draft.payload
  return {
    ...emptyPayload,
    ...saved,
    open: draft.revision > 0 ? saved.open !== false : true,
    fields: saved.fields ?? {},
    modules: saved.modules ?? [],
    navigation: saved.navigation ?? [],
    dictionary: flattenDictionary(saved.dictionary ?? {}),
  }
}

/**
 * 展示最近发布历史摘要。
 * @param props 当前草稿。
 * @returns 最近发布记录及加载反馈。
 */
function PublicationHistory({ draft }: { draft: Draft }) {
  const history = useLoad<Publication[]>(`/content/${encodeURIComponent(draft.id)}/publications/${encodeURIComponent(draft.locale)}`)
  return <div className="stack"><Feedback error={history.error} retry={history.reload} status={history.pending ? '正在读取发布记录…' : undefined} />
    {history.data && (history.data.length ? <ul>{history.data.map((item) => <li key={item.id}>草稿版本 {item.draftRevision} · {timestamp(item.publishedAt)} UTC · {item.payload.title || '站点配置'}</li>)}</ul> : <p className="empty">没有历史发布记录。</p>)}
  </div>
}

/**
 * 以只读列表展示不能作为独立官网页面打开的现行发布配置。
 * @param props 当前已发布快照以及是否为词典内容。
 * @returns 当前发布词典或栏目配置详情。
 */
function PublishedSettings({ publication, dictionary }: { publication: Publication; dictionary: boolean }) {
  const { payload } = publication
  return <details className="subpanel workspace-disclosure">
    <summary>查看当前发布内容</summary>
    <div className="stack module-body">
      {dictionary ? <dl className="workspace-details-grid">{Object.entries(flattenDictionary(payload.dictionary ?? {})).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl> : <>
        <h3>栏目顺序</h3>
        <ul>{[...(payload.navigation ?? [])].sort((a, b) => a.sortOrder - b.sortOrder).map(({ key, enabled }) => <li key={key}>{siteSections[key as keyof typeof siteSections] || key} · {enabled ? '已启用' : '已停用'}</li>)}</ul>
        {(payload.modules ?? []).length > 0 && <>
          <h3>首页模块顺序</h3>
          <ul>{[...payload.modules].sort((a, b) => a.sortOrder - b.sortOrder).map(({ id, title, enabled }) => <li key={id}>{title || id} · {enabled ? '已启用' : '已停用'}</li>)}</ul>
        </>}
      </>}
    </div>
  </details>
}

/**
 * 维护多语言词典键，允许用已录入语言建立空白翻译模板。
 * @param props 当前草稿、默认语言、词典内容、校验提示和更新方法。
 * @returns 翻译键字段列表。
 */
function DictionaryEditor({ draft, defaultLocale, value, errors, change }: {
  draft: Draft; defaultLocale: string; value: Record<string, string>; errors: Record<string, string>; change: (value: Record<string, string>) => void
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const keys = Object.keys(value).sort()
  const missingKey = errors.dictionary && keys.includes(errors.dictionary) ? errors.dictionary : ''

  /**
   * 从默认语言草稿读取所需键，保留当前语言已经填写的内容。
   * @returns 更新词典字段后完成。
   */
  async function loadTemplate(): Promise<void> {
    setPending(true)
    setError('')
    try {
      const current = defaultLocale && draft.locale !== defaultLocale
        ? await api<Draft>(`/content/${encodeURIComponent(draft.id)}/drafts/${encodeURIComponent(defaultLocale)}`)
        : undefined
      const defaults = flattenDictionary(current?.payload.dictionary ?? {})
      const matchingTemplate = ['zh-CN', 'en', 'es'].includes(draft.locale)
      const template = Object.keys(defaults).length ? defaults
        : flattenDictionary(await api<Record<string, unknown>>(`/languages/template${query({ locale: draft.locale })}`))
      const keepText = !Object.keys(defaults).length && matchingTemplate
      const initial = Object.fromEntries(Object.entries(template).map(([key, source]) => [key, keepText ? source : '']))
      change({ ...initial, ...value })
    } catch (failure) {
      setError(messageFor(failure))
    } finally {
      setPending(false)
    }
  }

  /**
   * 添加唯一有效的翻译键。
   * @returns {void} 无返回值。
   */
  function addKey(): void {
    const key = name.trim()
    if (!/^[A-Za-z][\w-]*(\.[A-Za-z][\w-]*)+$/.test(key) || Object.hasOwn(value, key)) {
      setError('请输入未使用的分组词典键，例如 Common.brand。')
      return
    }
    change({ ...value, [key]: '' })
    setError('')
    setName('')
  }

  return <section className="subpanel stack">
    <h3>界面翻译</h3>
    {errors.dictionary && !missingKey && <p className="field-error">{errors.dictionary}</p>}
    <div><button type="button" onClick={() => void loadTemplate()} disabled={pending}>{pending ? '正在导入…' : '添加基础词典条目'}</button></div>
    <div className="filter-row"><Field label="新增翻译键" value={name} onChange={(event) => setName(event.target.value)} /><button type="button" onClick={addKey}>添加翻译键</button></div>
    <Feedback error={error} />
    <div className="grid-fields">{keys.map((key) => <Field key={key} name={`dictionary.${key}`} label={key} value={value[key]} maxLength={1500}
      error={errors[`dictionary.${key}`] || (key === missingKey ? '请补齐此界面翻译。' : undefined)}
      onChange={(event) => change({ ...value, [key]: event.target.value })} />)}</div>
  </section>
}

/**
 * 编辑单语言草稿，保持草稿版本、变更和公开发布状态相互独立。
 * @param props 草稿数据、默认语言、当前会话和导航回调。
 * @returns 可保存、预览和发布的表单。
 */
function DraftForm({ initial, defaultLocale, session, navigate, setDirty, reload }: {
  initial: Draft; defaultLocale: string; session: Session; navigate: (path: string) => void
  setDirty: (dirty: boolean) => void; reload: () => void
}) {
  const [draft, setDraft] = useState(initial)
  const [values, setValues] = useState(() => draftValues(initial))
  const [dirty, setLocalDirty] = useState(false)
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState<{ error?: string; status?: string; fields?: Record<string, string>; conflict?: boolean }>({})
  const [showHistory, setShowHistory] = useState(false)
  const confirm = useConfirmation()
  const publicationKey = useRef<{ revision: number; key: string } | null>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const form = useRef<HTMLFormElement>(null)
  const base = `/content/${encodeURIComponent(draft.id)}`
  const locale = encodeURIComponent(draft.locale)
  const previewPath = `/preview/${encodeURIComponent(draft.id)}/${locale}`
  const global = draft.kind === 'site_config' && draft.locale === 'und'
  const dictionary = draft.kind === 'ui_dictionary'
  const contentTitle = values.title || fixedPages[draft.key as keyof typeof fixedPages] || contentKinds[draft.kind]
  const canWrite = session.capabilities.includes('content.write')
  const canPublish = session.capabilities.includes('content.publish')
  const unpublished = draft.publication && draft.publication.draftRevision !== draft.revision

  useEffect(() => () => activeRequest.current?.abort(), [])

  useEffect(() => {
    if (busy || !feedback.fields || !Object.keys(feedback.fields).length) return
    const invalid = form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
    for (let parent = invalid?.parentElement; parent && parent !== form.current; parent = parent.parentElement) {
      if (parent instanceof HTMLDetailsElement) parent.open = true
    }
    invalid?.focus()
  }, [busy, feedback.fields])

  /**
   * 更新本地草稿并保护导航时的未保存修改。
   * @param next 更新后的当前语言表单。
   * @returns {void} 无返回值。
   */
  function change(next: Payload): void {
    setValues(next)
    setLocalDirty(true)
    setDirty(true)
  }

  /**
   * 使用当前服务端版本保存草稿，发生冲突时保留编辑内容。
   * @param event 草稿编辑表单提交事件。
   * @returns 保存请求结束时完成。
   */
  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    setBusy('save')
    setFeedback({})
    try {
      const payload = { ...values, dictionary: dictionary ? values.dictionary : undefined }
      const saved = await api<Draft>(`${base}/drafts/${locale}`, {
        method: 'PUT', body: JSON.stringify({ revision: draft.revision, payload }), signal: controller.signal,
      }, session.csrfToken)
      if (controller.signal.aborted) return
      setDraft(saved)
      setValues(draftValues(saved))
      setLocalDirty(false)
      setDirty(false)
      setFeedback({ status: `草稿版本 ${saved.revision} 已保存。` })
    } catch (error) {
      if (!controller.signal.aborted) showFailure(error)
    } finally {
      activeRequest.current = null
      if (!controller.signal.aborted) setBusy('')
    }
  }

  /**
   * 将服务端错误映射到状态提示及字段错误。
   * @param error API 或网络请求抛出的错误。
   * @returns {void} 无返回值。
   */
  function showFailure(error: unknown): void {
    const fields = error instanceof ApiError ? error.fields : undefined
    if (error instanceof ApiError && error.status === 409 && (!error.code || error.code === 'revision_conflict')) {
      setFeedback({ error: `${error.message} 当前输入已保留，可先复制改动再重新读取服务端版本。`, conflict: true, fields })
    } else {
      setFeedback({ error: messageFor(error), fields })
    }
  }

  /**
   * 确认放弃编辑区的本地内容，然后重新获取当前服务端草稿。
   * @param trigger 发起确认的按钮。
   * @returns 确认并刷新后结束。
   */
  async function reloadDraft(trigger: HTMLButtonElement): Promise<void> {
    if (activeRequest.current) return
    const confirmed = await confirm({
      title: '重新读取草稿',
      description: '将丢弃编辑框中的未保存内容。可先取消并复制需要保留的改动。',
      actionLabel: '重新读取',
      danger: true,
      trigger,
    })
    if (!confirmed || !form.current || activeRequest.current) return
    setDirty(false)
    reload()
  }

  /**
   * 执行当前语言的发布、下架，或删除全部语言的稳定内容项。
   * @param action 待确认的后台操作。
   * @param trigger 发起确认的按钮。
   * @returns 请求完成并刷新相应状态后结束。
   */
  async function publicationAction(action: 'publish' | 'unpublish' | 'delete', trigger: HTMLButtonElement): Promise<void> {
    if (activeRequest.current) return
    const language = global ? '全部语言' : draft.locale
    const categoryImpact = draft.kind === 'category' ? '已发布的关联内容须先更换或清除分类，或下架后才能继续。' : ''
    const messages = {
      publish: { title: '发布内容', description: `将发布「${contentTitle}」版本 ${draft.revision}，影响范围为 ${language}。`, actionLabel: '确认发布' },
      unpublish: { title: '下架内容', description: `「${contentTitle}」的 ${language} 公开入口将不可访问。${categoryImpact}`, actionLabel: '确认下架', danger: true },
      delete: { title: '删除内容', description: `将删除「${contentTitle}」全部语言的内容。历史发布记录会保留。${categoryImpact}`, actionLabel: '确认删除', danger: true },
    }
    const confirmed = await confirm({ ...messages[action], trigger })
    if (!confirmed || !form.current || activeRequest.current) return
    const controller = new AbortController()
    activeRequest.current = controller
    setBusy(action)
    setFeedback({})
    try {
      if (action === 'publish') {
        if (publicationKey.current?.revision !== draft.revision) publicationKey.current = { revision: draft.revision, key: crypto.randomUUID() }
        const publication = await api<Publication>(`${base}/publications/${locale}`, {
          method: 'POST', body: JSON.stringify({ revision: draft.revision }),
          headers: { 'Idempotency-Key': publicationKey.current.key },
          signal: controller.signal,
        }, session.csrfToken)
        if (controller.signal.aborted) return
        publicationKey.current = null
        setDraft({ ...draft, publication, status: 'published' })
        setShowHistory(false)
        setFeedback({ status: `${language}已发布，线上内容将从当前发布版本读取。` })
      } else if (action === 'unpublish') {
        await api(`${base}/unpublish/${locale}`, { method: 'POST', signal: controller.signal }, session.csrfToken)
        if (controller.signal.aborted) return
        publicationKey.current = null
        setDraft({ ...draft, publication: undefined, status: 'unpublished' })
        setFeedback({ status: `${language}已下架。` })
      } else {
        await api(base, { method: 'DELETE', signal: controller.signal }, session.csrfToken)
        if (controller.signal.aborted) return
        setDirty(false)
        navigate(`/admin/content/${draft.kind}`)
      }
    } catch (error) {
      if (!controller.signal.aborted) showFailure(error)
    } finally {
      activeRequest.current = null
      if (!controller.signal.aborted) setBusy('')
    }
  }

  const errors = feedback.fields ?? {}
  return (
    <div className="workspace-flow">
      <section className="panel workspace-release" aria-label="草稿与发布">
        <div className="workspace-heading">
          <h2>发布状态</h2>
          <div className="workspace-status-group">
            <span className="badge workspace-status" data-status="draft">{draft.revision ? `草稿版本 ${draft.revision}` : '尚无草稿'}</span>
            <span className="badge workspace-status" data-status={draft.publication ? (unpublished ? 'changed' : 'published') : draft.status}>{draft.publication ? (unpublished ? '有未发布修改' : '已发布') : draft.status === 'unpublished' ? '已下架' : '当前未发布'}</span>
            {dirty && <span className="badge workspace-status" data-status="changed">存在未保存的修改</span>}
          </div>
        </div>
        {draft.publication && <p className="muted workspace-numeric">当前发布版本 {draft.publication.draftRevision} · {timestamp(draft.publication.publishedAt)} UTC · {draft.publication.payload.title || contentTitle}</p>}
        <div className="action-row">
          {draft.revision > 0 && !dirty && !global && !dictionary && session.capabilities.includes('content.preview') && <a className="button-link" href={`${previewPath}?revision=${draft.revision}`} target="_blank" rel="noopener noreferrer">预览草稿（新窗口）</a>}
          {draft.publication && !global && !dictionary && session.capabilities.includes('content.preview') && <a className="button-link" href={`${previewPath}?publication=${encodeURIComponent(draft.publication.id)}`} target="_blank" rel="noopener noreferrer">查看当前发布内容（新窗口）</a>}
          {canPublish && <button type="button" className="primary" disabled={!draft.revision || dirty || Boolean(busy)} onClick={(event) => void publicationAction('publish', event.currentTarget)}>{busy === 'publish' ? '正在发布…' : `发布${global ? '全站配置' : '该语言'}`}</button>}
          {canPublish && draft.publication && <button type="button" disabled={Boolean(busy)} onClick={(event) => void publicationAction('unpublish', event.currentTarget)}>下架该版本</button>}
          {session.capabilities.includes('content.delete') && ['service', 'product', 'article', 'category', 'job'].includes(draft.kind) && <button type="button" className="danger" disabled={dirty || Boolean(busy)} onClick={(event) => void publicationAction('delete', event.currentTarget)}>删除内容</button>}
          <button type="button" onClick={() => setShowHistory(!showHistory)} aria-expanded={showHistory}>{showHistory ? '收起发布记录' : '查看发布记录'}</button>
        </div>
        {draft.publication && (global || dictionary) && <PublishedSettings publication={draft.publication} dictionary={dictionary} />}
        {showHistory && <PublicationHistory draft={draft} />}
        <Feedback error={feedback.error} status={feedback.status} />
        {feedback.conflict && <div><button type="button" onClick={(event) => void reloadDraft(event.currentTarget)}>重新读取服务端版本</button></div>}
        {Object.keys(errors).length > 0 && <ul className="field-error">{Object.entries(errors).map(([field, error]) => <li key={field}>{error}</li>)}</ul>}
      </section>
      <form className="panel workspace-editor form-stack" onSubmit={save} ref={form}>
        <fieldset className="form-stack form-fields" disabled={Boolean(busy) || !canWrite}>
        {global ? <>
          <NavigationFields global value={values.navigation} error={errors.navigation} change={(navigation) => change({ ...values, navigation })} />
          <ModuleFields global referenceLocale={defaultLocale} value={values.modules} session={session} errors={errors} change={(modules) => change({ ...values, modules })} />
        </> : dictionary ? <DictionaryEditor draft={draft} defaultLocale={defaultLocale} value={values.dictionary} errors={errors} change={(dictionary) => change({ ...values, dictionary })} /> : <>
          <section className="stack workspace-editor-section">
            <h2>基础内容</h2>
            <div className="workspace-title-fields">
              <Field label="标题" name="title" maxLength={160} value={values.title} error={errors.title} onChange={(event) => change({ ...values, title: event.target.value })} />
              <Field label="展示顺序" name="sortOrder" type="number" value={values.sortOrder} error={errors.sortOrder} onChange={(event) => change({ ...values, sortOrder: event.target.valueAsNumber || 0 })} />
            </div>
            <TextArea label="摘要" name="summary" rows={3} maxLength={600} value={values.summary} error={errors.summary} onChange={(event) => change({ ...values, summary: event.target.value })} />
            <BodyEditor value={values.body} error={errors.body} session={session} change={(body) => change({ ...values, body })} />
            {['article', 'product'].includes(draft.kind) && <Field label="分类内容编号" name="categoryId" value={values.categoryId} error={errors.categoryId} onChange={(event) => change({ ...values, categoryId: event.target.value })} />}
            {draft.kind === 'job' && <label className="check"><input type="checkbox" checked={values.open} onChange={(event) => change({ ...values, open: event.target.checked })} />接受应聘登记</label>}
          </section>
          <BusinessFields kind={draft.kind} value={values} session={session} errors={errors} change={change} />
          {draft.kind === 'site_config' && <NavigationFields global={false} value={values.navigation} error={errors.navigation} change={(navigation) => change({ ...values, navigation })} />}
          <section className="subpanel stack">
            <h3>图片与搜索摘要</h3>
            <AssetField label="封面图片" value={values.coverId} alt={values.coverAlt} session={session} error={errors.coverId} change={(coverId) => change({ ...values, coverId })} />
            <Field label="封面图片替代文本" name="coverAlt" maxLength={300} value={values.coverAlt} error={errors.coverAlt} onChange={(event) => change({ ...values, coverAlt: event.target.value })} />
            <Field label="SEO 标题" name="seoTitle" maxLength={160} value={values.seoTitle} error={errors.seoTitle} onChange={(event) => change({ ...values, seoTitle: event.target.value })} />
            <TextArea label="SEO 描述" name="seoDescription" maxLength={350} rows={3} value={values.seoDescription} error={errors.seoDescription} onChange={(event) => change({ ...values, seoDescription: event.target.value })} />
          </section>
          {draft.kind !== 'site_config' && <ModuleFields value={values.modules} session={session} errors={errors} change={(modules) => change({ ...values, modules })} />}
        </>}
        <div className="workspace-save-actions"><button type="submit" className="primary">{busy === 'save' ? '正在保存…' : '保存草稿'}</button></div>
        </fieldset>
      </form>
    </div>
  )
}

/**
 * 载入某个编辑语言的草稿后渲染编辑器。
 * @param props 编辑选项及确认过的当前语言。
 * @returns 编辑器加载及内容状态。
 */
function EditorLanguage({ options, current, defaultLocale }: {
  options: EditorProps; current: string; defaultLocale: string
}) {
  const path = `/content/${encodeURIComponent(options.id)}/drafts/${encodeURIComponent(current)}`
  const result = useLoad<Draft>(path)
  return <>
    <Feedback error={result.error} retry={result.reload} status={result.pending ? '正在读取草稿…' : undefined} />
    {result.data && <DraftForm key={result.key} initial={result.data} defaultLocale={defaultLocale} session={options.session} navigate={options.navigate} setDirty={options.setDirty} reload={result.reload} />}
  </>
}

/**
 * 选择内容编辑语言并加载单个草稿版本。
 * @param options 内容编号、语言、会话和导航方法。
 * @returns 分语言内容编辑页面。
 */
export function ContentEditor(options: EditorProps) {
  const languages = useLoad<Languages>('/languages')
  if (!languages.data) return <Feedback error={languages.error} retry={languages.reload} status={languages.pending ? '正在读取可用语言…' : undefined} />
  const choices = editorLanguages(languages.data, options.kind)
  const current = options.requestedLocale && choices.some(({ code }) => code === options.requestedLocale) ? options.requestedLocale : preferredEditingLocale(languages.data)
  const localeChoices = options.kind === 'site_config'
    ? choices.filter(({ code }) => current === 'und' ? code === 'und' : code !== 'und')
    : choices
  const back = options.kind === 'site_config' ? '/admin/site' : `/admin/content/${options.kind}`

  return <div className="admin-page workspace-flow">
    <div className="workspace-editor-toolbar">
      <a className="button-link workspace-back-link" href={back} onClick={(event) => followLink(event, options.navigate)}>返回{options.kind === 'site_config' ? '站点配置' : '内容列表'}</a>
      <SelectField className="compact" label="编辑语言" value={current} disabled={!current} options={languageOptions(localeChoices)} onValueChange={(value) => {
        options.navigate(editPath(options.kind, options.id, value))
      }} />
    </div>
    {current ? <EditorLanguage key={current} options={options} current={current} defaultLocale={languages.data.defaultLocale} />
      : <p className="empty">请先在语言管理中登记站点语言。</p>}
  </div>
}
