/**
 * 管理员维护语言、默认语言及后台账号的页面。
 */
import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, messageFor, query } from '../api'
import type { Account, Language, Languages, Page, ContentEntry, Role, Session } from '../model'
import { Feedback, Field, TableRegion } from '../ui'
import { useLoad } from '../resources'

const blankLanguage: Language = { code: '', displayName: '', enabled: false, sortOrder: 0, direction: 'ltr' }

/**
 * 打开语言管理并应用服务器对启用和默认语言的约束。
 * @param props 当前会话与词典编辑跳转方法。
 * @returns 语言管理页面。
 */
export function LanguagesPage({ session, navigate }: { session: Session; navigate: (path: string) => void }) {
  const result = useLoad<Languages>('/languages')
  const [language, setLanguage] = useState<Language | null>(null)
  const [existing, setExisting] = useState(false)
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState({ error: '', status: '' })

  /**
   * 更新正在编辑的单个语言属性。
   * @param key 当前字段名。
   * @param value 最新字段内容。
   * @returns {void} 无返回值。
   */
  function change<K extends keyof Language>(key: K, value: Language[K]): void {
    setLanguage((current) => current && { ...current, [key]: value })
  }

  /**
   * 创建语言或更新语言配置。
   * @param event 表单提交事件。
   * @returns 请求结束时完成。
   */
  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!language || pending) return
    if (existing && language.enabled && !window.confirm(`保存后，${language.displayName} 将按此配置对访客开放。确定保存吗？`)) return
    setPending(true)
    setFeedback({ error: '', status: '' })
    try {
      await api(existing ? `/languages/${encodeURIComponent(language.code)}` : '/languages', {
        method: existing ? 'PUT' : 'POST',
        body: JSON.stringify(language),
      }, session.csrfToken)
      setLanguage(null)
      setFeedback({ error: '', status: '语言配置已保存。' })
      result.reload()
    } catch (error) {
      setFeedback({ error: messageFor(error), status: '' })
    } finally {
      setPending(false)
    }
  }

  /**
   * 将当前已启用的语言设为官网默认语言。
   * @param item 目标语言。
   * @returns 请求结束时完成。
   */
  async function makeDefault(item: Language): Promise<void> {
    if (!window.confirm(`将官网默认语言改为${item.displayName}？未选择语言的访客将进入该语言首页。`)) return
    setPending(true)
    setFeedback({ error: '', status: '' })
    try {
      await api('/languages/default', { method: 'PUT', body: JSON.stringify({ locale: item.code }) }, session.csrfToken)
      setFeedback({ error: '', status: '默认语言已更新。' })
      result.reload()
    } catch (error) {
      setFeedback({ error: messageFor(error), status: '' })
    } finally {
      setPending(false)
    }
  }

  /**
   * 在该语言下打开统一界面词典草稿，必要时先创建固定内容项。
   * @param locale 要编辑的语言代码。
   * @returns 跳转完成时结束。
   */
  async function openDictionary(locale: string): Promise<void> {
    setPending(true)
    setFeedback({ error: '', status: '' })
    try {
      const list = await api<Page<ContentEntry>>(`/content/ui_dictionary${query({ locale, key: 'default' })}`)
      const entry = list.items?.[0] ?? await api<{ id: string }>('/content/ui_dictionary', {
        method: 'POST',
        body: JSON.stringify({ key: 'default' }),
      }, session.csrfToken)
      navigate(`/admin/content/ui_dictionary/${encodeURIComponent(entry.id)}?locale=${encodeURIComponent(locale)}`)
    } catch (error) {
      setFeedback({ error: messageFor(error), status: '' })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="stack">
      <Feedback error={result.error} retry={result.reload} status={result.pending ? '正在读取语言…' : undefined} />
      <Feedback {...feedback} />
      <section className="panel stack">
        <div className="action-row">
          <button type="button" className="primary" disabled={pending} onClick={() => { setLanguage(blankLanguage); setExisting(false) }}>新增语言</button>
          <p className="muted">先发布对应词典和首页，再启用语言。停用当前默认语言前需切换默认语言。</p>
        </div>
        {result.data && (
          <TableRegion label="语言列表">
            <table>
              <thead><tr><th>语言</th><th>标识</th><th>方向</th><th>顺序</th><th>状态</th><th>操作</th></tr></thead>
              <tbody>{(result.data.languages ?? []).filter((item) => item.code !== 'und').map((item) => (
                <tr key={item.code}>
                  <td>{item.displayName}</td><td>{item.code}</td><td>{item.direction === 'rtl' ? '从右到左' : '从左到右'}</td><td>{item.sortOrder}</td>
                  <td>{item.enabled ? '已启用' : '已停用'}{item.code === result.data?.defaultLocale && ' · 默认'}</td>
                  <td className="action-row">
                    <button type="button" disabled={pending} onClick={() => { setLanguage(item); setExisting(true) }}>编辑</button>
                    <button type="button" disabled={pending} onClick={() => void openDictionary(item.code)}>编辑词典</button>
                    {item.enabled && item.code !== result.data?.defaultLocale && <button type="button" disabled={pending} onClick={() => void makeDefault(item)}>设为默认</button>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </TableRegion>
        )}
      </section>
      {language && (
        <section className="panel">
          <h2>{existing ? `编辑 ${language.displayName}` : '新增语言'}</h2>
          <form className="form-stack" onSubmit={save}>
            <div className="grid-fields">
              <Field label="语言标识" value={language.code} readOnly={existing} required maxLength={35} placeholder="例如 fr-CA" onChange={(event) => change('code', event.target.value)} />
              <Field label="原生显示名称" value={language.displayName} required maxLength={80} onChange={(event) => change('displayName', event.target.value)} />
              <Field label="展示顺序" type="number" value={language.sortOrder} onChange={(event) => change('sortOrder', event.target.valueAsNumber || 0)} />
              <label className="field"><span className="label">书写方向</span><select value={language.direction} onChange={(event) => change('direction', event.target.value === 'rtl' ? 'rtl' : 'ltr')}><option value="ltr">从左到右</option><option value="rtl">从右到左</option></select></label>
            </div>
            {existing && <label className="check"><input type="checkbox" checked={language.enabled} disabled={result.data?.defaultLocale === language.code} onChange={(event) => change('enabled', event.target.checked)} />启用此语言</label>}
            <div className="action-row">
              <button type="submit" className="primary" disabled={pending}>{pending ? '正在保存…' : '保存语言'}</button>
              <button type="button" disabled={pending} onClick={() => setLanguage(null)}>取消</button>
            </div>
          </form>
        </section>
      )}
    </div>
  )
}

const emptyAccount: Account = { id: '', login: '', displayName: '', role: 'editor', enabled: true }

/**
 * 新增、启停、修改角色或重置后台账号密码。
 * @param props 当前管理员会话。
 * @returns 账号管理页面。
 */
export function UsersPage({ session }: { session: Session }) {
  const result = useLoad<Account[]>('/users')
  const [account, setAccount] = useState<Account | null>(null)
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState({ error: '', status: '' })

  /**
   * 打开表单时清除之前输入的密码。
   * @param item 要编辑的账号或空白初始账号。
   * @returns {void} 无返回值。
   */
  function choose(item: Account): void {
    setPassword('')
    setAccount(item)
    setFeedback({ error: '', status: '' })
  }

  /**
   * 新建账号或保存修改，未填密码时保持原密码。
   * @param event 账号表单提交事件。
   * @returns 请求结束时完成。
   */
  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!account || pending) return
    const body = { login: account.login, displayName: account.displayName, role: account.role, enabled: account.enabled, password: password || undefined }
    setFeedback({ error: '', status: '' })
    setPending(true)
    try {
      await api(account.id ? `/users/${encodeURIComponent(account.id)}` : '/users', {
        method: account.id ? 'PUT' : 'POST',
        body: JSON.stringify(body),
      }, session.csrfToken)
      setAccount(null)
      setPassword('')
      setFeedback({ error: '', status: '账号已保存。' })
      result.reload()
    } catch (error) {
      setFeedback({ error: messageFor(error), status: '' })
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="stack">
      <Feedback error={result.error} retry={result.reload} status={result.pending ? '正在读取账号…' : undefined} />
      <Feedback {...feedback} />
      <section className="panel stack">
        <div><button type="button" className="primary" onClick={() => choose(emptyAccount)}>新增账号</button></div>
        {result.data && <TableRegion label="账号列表"><table>
          <thead><tr><th>账号</th><th>显示名称</th><th>角色</th><th>状态</th><th>操作</th></tr></thead>
          <tbody>{result.data.map((item) => <tr key={item.id}>
            <td>{item.login}</td><td>{item.displayName}</td><td>{item.role === 'admin' ? '管理员' : '内容编辑'}</td>
            <td>{item.enabled ? '已启用' : '已停用'}</td><td><button type="button" onClick={() => choose(item)}>编辑</button></td>
          </tr>)}</tbody>
        </table></TableRegion>}
      </section>
      {account && <section className="panel">
        <h2>{account.id ? `编辑 ${account.login}` : '新增账号'}</h2>
        <form className="form-stack" onSubmit={save}>
          <div className="grid-fields">
            <Field label="登录账号" value={account.login} readOnly={Boolean(account.id)} required maxLength={80} autoComplete="off" onChange={(event) => setAccount({ ...account, login: event.target.value })} />
            <Field label="显示名称" value={account.displayName} required maxLength={100} onChange={(event) => setAccount({ ...account, displayName: event.target.value })} />
            <label className="field"><span className="label">角色</span><select value={account.role} disabled={account.id === session.user.id} onChange={(event) => setAccount({ ...account, role: event.target.value as Role })}><option value="admin">管理员</option><option value="editor">内容编辑</option></select></label>
            <Field label={account.id ? '新密码' : '初始密码'} type="password" value={password} required={!account.id} minLength={12} maxLength={72} autoComplete="new-password" hint={account.id ? '留空时保留现有密码。' : '请输入至少 12 个字符。'} onChange={(event) => setPassword(event.target.value)} />
          </div>
          <label className="check"><input type="checkbox" checked={account.enabled} disabled={account.id === session.user.id} onChange={(event) => setAccount({ ...account, enabled: event.target.checked })} />启用账号</label>
          <div className="action-row"><button type="submit" className="primary" disabled={pending}>{pending ? '正在保存…' : '保存账号'}</button><button type="button" disabled={pending} onClick={() => { setAccount(null); setPassword('') }}>取消</button></div>
        </form>
      </section>}
    </div>
  )
}
