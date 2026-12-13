/**
 * 管理端入口，负责会话校验、路由守卫和工作台导航。
 */
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { api, ApiError, messageFor } from './api'
import { contentKinds, leadTypes } from './model'
import type { ContentKind, LeadType, Session } from './model'
import { followLink, safeAdminPath, useAdminNavigation } from './navigation'
import { Feedback, Field } from './ui'
import { ContentEditor, ContentList, SitePage } from './pages/content'
import { LanguagesPage, UsersPage } from './pages/settings'
import { LeadsPage } from './pages/leads'
import './App.css'

type LoginState = { busy: boolean; session?: Session; error?: string }
type NavLink = { label: string; href: string; capability: string }

/**
 * 验证服务端能力是否允许访问相应功能。
 * @param session 当前经过验证的账号会话。
 * @param capability 功能能力名称。
 * @returns 当前账号是否具有该能力。
 */
function allowed(session: Session, capability: string): boolean {
  return session.capabilities.includes(capability)
}

/**
 * 从工作台地址解析登录返回项。
 * @param path 当前后台路径和查询。
 * @returns 已验证的返回路径。
 */
function returnPath(path: string): string {
  const current = new URL(path, window.location.origin)
  if (current.pathname === '/admin/login') return safeAdminPath(current.searchParams.get('returnTo'))
  return safeAdminPath(path)
}

/**
 * 显示登录表单并把会话交回工作台。
 * @param props 登录成功回调、会话检查错误及其重试动作。
 * @returns 登录视图。
 */
function LoginPage({ loggedIn, connectionError, retry }: {
  loggedIn: (session: Session) => void; connectionError?: string; retry: () => void
}) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  /**
   * 提交账号和密码。认证失败只提示凭据错误。
   * @param event 登录表单提交事件。
   * @returns 请求完成后结束。
   */
  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setPending(true)
    setError('')
    try {
      const session = await api<Session>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ login: values.get('login'), password: values.get('password') }),
      })
      loggedIn(session)
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 401 ? '账号或密码有误，请重试。' : messageFor(failure))
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="login-page">
      <section className="panel login-panel" aria-labelledby="login-title">
        <h1 id="login-title">登录管理后台</h1>
        <Feedback error={connectionError} retry={retry} />
        <Feedback error={error} />
        <form className="form-stack" onSubmit={submit}>
          <Field label="账号" name="login" autoComplete="username" maxLength={80} required />
          <Field label="密码" name="password" type="password" autoComplete="current-password" required />
          <button className="primary" type="submit" disabled={pending}>{pending ? '正在登录…' : '登录'}</button>
        </form>
      </section>
    </main>
  )
}

const links: NavLink[] = [
  { label: '站点配置', href: '/admin/site', capability: 'site.manage' },
  { label: '语言', href: '/admin/languages', capability: 'language.manage' },
  ...Object.entries(contentKinds).filter(([kind]) => kind !== 'site_config').map(([kind, label]) => ({
    label, href: `/admin/content/${kind}`, capability: 'content.read',
  })),
  ...Object.entries(leadTypes).map(([type, label]) => ({ label, href: `/admin/leads/${type}`, capability: 'leads.read' })),
  { label: '账号', href: '/admin/users', capability: 'users.manage' },
]

/**
 * 根据已验证的应用路径选择业务页面。
 * @param props 当前路径、会话及导航回调。
 * @returns 页面标题和页面主体。
 */
function resolvePage({ pathname, search, session, navigate, setDirty }: {
  pathname: string; search: URLSearchParams; session: Session
  navigate: (path: string) => void; setDirty: (dirty: boolean) => void
}): { title: string; page: ReactNode } {
  const parts = pathname.replace(/\/$/, '').split('/')
  const section = parts[2] || (allowed(session, 'site.manage') ? 'site' : 'content')
  const contentKind = parts[3] || 'page'

  const forbidden = {
    title: '权限不足',
    page: <div className="panel"><p>当前账号没有访问该页面的权限。</p><button type="button" onClick={() => navigate('/admin/content/page')}>返回固定页面</button></div>,
  }
  if (section === 'site' && parts.length <= 3) {
    return allowed(session, 'site.manage')
      ? { title: '站点配置', page: <SitePage session={session} navigate={navigate} setDirty={setDirty} /> }
      : forbidden
  }
  if (section === 'languages' && parts.length === 3) {
    return allowed(session, 'language.manage')
      ? { title: '语言', page: <LanguagesPage session={session} navigate={navigate} /> }
      : forbidden
  }
  if (section === 'users' && parts.length === 3) {
    return allowed(session, 'users.manage') ? { title: '账号', page: <UsersPage session={session} /> } : forbidden
  }
  if (section === 'leads' && Object.hasOwn(leadTypes, parts[3]) && parts.length <= 5) {
    if (!allowed(session, 'leads.read')) return forbidden
    const type = parts[3] as LeadType
    return { title: leadTypes[type], page: <LeadsPage key={type} type={type} id={parts[4]} session={session} navigate={navigate} /> }
  }
  if (section === 'content' && Object.hasOwn(contentKinds, contentKind) && parts.length <= 5) {
    if (!allowed(session, 'content.read') || (contentKind === 'site_config' && !allowed(session, 'site.manage'))) return forbidden
    const kind = contentKind as ContentKind
    const id = parts[4]
    return {
      title: contentKinds[kind],
      page: id
        ? <ContentEditor key={`${kind}/${id}/${search.get('locale') ?? ''}`} kind={kind} id={id} requestedLocale={search.get('locale')} session={session} navigate={navigate} setDirty={setDirty} />
        : <ContentList key={kind} kind={kind} session={session} navigate={navigate} />,
    }
  }
  return {
    title: '页面未找到',
    page: <div className="panel"><button type="button" onClick={() => navigate('/admin/content/page')}>返回固定页面</button></div>,
  }
}

/**
 * 渲染管理端会话与业务工作区。
 * @returns 当前阶段的管理端页面。
 */
export default function App() {
  const { path, navigate, setDirty } = useAdminNavigation()
  const [login, setLogin] = useState<LoginState>({ busy: true })
  const [checkVersion, setCheckVersion] = useState(0)
  const [signout, setSignout] = useState({ busy: false, error: '' })
  const heading = useRef<HTMLHeadingElement>(null)
  const mobileMenu = useRef<HTMLDetailsElement>(null)
  const target = new URL(path, window.location.origin)

  useEffect(() => {
    const controller = new AbortController()
    api<Session>('/me', { signal: controller.signal }).then((session) => {
      if (!controller.signal.aborted) setLogin({ busy: false, session })
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      setLogin({ busy: false, error: error instanceof ApiError && error.status === 401 ? undefined : messageFor(error) })
    })
    /** 将失效会话和当前页加载的数据从工作区撤下。 */
    function onExpired() {
      setLogin({ busy: false, error: '会话已过期，请重新登录。' })
    }
    window.addEventListener('admin:session-expired', onExpired)
    return () => {
      controller.abort()
      window.removeEventListener('admin:session-expired', onExpired)
    }
  }, [checkVersion])

  useEffect(() => {
    if (!login.busy && !login.session && !path.startsWith('/admin/login')) {
      navigate(`/admin/login?returnTo=${encodeURIComponent(returnPath(path))}`, true)
    }
    if (login.session && path.startsWith('/admin/login')) navigate(returnPath(path), true)
  }, [login, path, navigate])

  useEffect(() => {
    heading.current?.focus()
    if (mobileMenu.current) mobileMenu.current.open = false
  }, [path, login.session])

  /**
   * 退出当前会话，服务端失败时留在工作区并明确提示。
   * @param session 当前经过验证的账号会话。
   * @returns 请求完成后结束。
   */
  async function logOut(session: Session): Promise<void> {
    if (!window.confirm('确定退出管理后台吗？尚未保存的编辑将丢失。')) return
    setSignout({ busy: true, error: '' })
    try {
      await api('/auth/logout', { method: 'POST' }, session.csrfToken)
      setLogin({ busy: false })
      navigate('/admin/login', true)
      setSignout({ busy: false, error: '' })
    } catch (error) {
      setSignout({ busy: false, error: messageFor(error) })
    }
  }

  if (login.busy) return <main className="login-page"><p role="status">正在验证会话…</p></main>
  if (!login.session) return <LoginPage loggedIn={(session) => {
    navigate(returnPath(path), true)
    setLogin({ busy: false, session })
  }} connectionError={login.error} retry={() => {
    setLogin({ busy: true })
    setCheckVersion((value) => value + 1)
  }} />

  const session = login.session
  const selected = resolvePage({ pathname: target.pathname, search: target.searchParams, session, navigate, setDirty })
  const nav = links.filter((link) => allowed(session, link.capability)).map(({ href, label }) => {
    const active = target.pathname === href || target.pathname.startsWith(`${href}/`)
    return <a key={href} href={href} aria-current={active ? 'page' : undefined} onClick={(event) => followLink(event, navigate)}>{label}</a>
  })
  return (
    <div className="workspace">
      <a className="skip-link" href="#workspace-main">跳到主要内容</a>
      <aside className="side-nav">
        <strong className="workspace-name">官网管理后台</strong>
        <nav aria-label="后台功能">{nav}</nav>
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <details ref={mobileMenu} className="mobile-nav">
            <summary>后台功能</summary>
            <nav aria-label="后台功能">{nav}</nav>
          </details>
          <div className="account-tools">
            <span>{session.user.displayName}</span>
            <button type="button" className="quiet" onClick={() => void logOut(session)} disabled={signout.busy}>{signout.busy ? '正在退出…' : '退出登录'}</button>
          </div>
        </header>
        <main id="workspace-main" className="workspace-main">
          <h1 ref={heading} tabIndex={-1}>{selected.title}</h1>
          <Feedback error={signout.error} />
          {selected.page}
        </main>
      </div>
    </div>
  )
}
