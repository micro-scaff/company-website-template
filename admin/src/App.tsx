/**
 * 管理端入口，负责会话校验、路由守卫与响应式工作台。
 */
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { api, ApiError, messageFor } from './api'
import { AdminIcon } from './admin-icons'
import type { AdminIconName } from './admin-icons'
import { ConfirmationProvider } from './confirmation'
import { contentKinds, leadTypes } from './model'
import type { ContentKind, LeadType, Session } from './model'
import { followLink, safeAdminPath, useAdminNavigation } from './navigation'
import { Feedback, Field } from './ui'
import { ContentEditor, ContentList, SitePage } from './pages/content'
import { LanguagesPage, UsersPage } from './pages/settings'
import { LeadsPage } from './pages/leads'
import { useConfirmation } from './use-confirmation'
import './App.css'

type LoginState = { busy: boolean; session?: Session; error?: string }
type NavLink = { label: string; href: string; capability: string; icon: AdminIconName }
type NavGroup = { label: string; links: NavLink[] }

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
 * 在登录页和工作台展示一致的管理台标识。
 * @returns 管理台标识与名称。
 */
function WorkspaceBrand() {
  return <div className="workspace-brand">
    <span className="brand-mark"><AdminIcon name="brand" /></span>
    <strong>官网管理后台</strong>
  </div>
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
  const [passwordVisible, setPasswordVisible] = useState(false)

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
      <div className="login-identity">
        <WorkspaceBrand />
        <div className="login-illustration" aria-hidden="true">
          <div className="login-illustration-surface"><i /><i /><i /><i /></div>
        </div>
      </div>
      <section className="login-form-area" aria-labelledby="login-title">
        <div className="login-panel">
          <h1 id="login-title">登录管理后台</h1>
          <Feedback error={connectionError} retry={retry} />
          <Feedback error={error} />
          <form className="form-stack" onSubmit={submit}>
            <Field label="账号" name="login" autoComplete="username" maxLength={80} required />
            <div className="password-control">
              <Field label="密码" name="password" type={passwordVisible ? 'text' : 'password'} autoComplete="current-password" required />
              <button type="button" className="quiet password-visibility" aria-label={passwordVisible ? '隐藏密码' : '显示密码'} onClick={() => setPasswordVisible(!passwordVisible)}>
                <AdminIcon name={passwordVisible ? 'eyeOff' : 'eye'} />
              </button>
            </div>
            <button className="primary" type="submit" disabled={pending}>{pending ? '正在登录…' : '登录'}</button>
          </form>
        </div>
      </section>
    </main>
  )
}

const contentIcons = {
  page: 'page', service: 'service', product: 'product', article: 'article', category: 'category', job: 'job', ui_dictionary: 'dictionary',
} satisfies Record<Exclude<ContentKind, 'site_config'>, AdminIconName>

const leadIcons = {
  consultation: 'consultation', partnership: 'partnership', application: 'application',
} satisfies Record<LeadType, AdminIconName>

const navigationGroups: NavGroup[] = [
  {
    label: '站点设置',
    links: [
      { label: '站点配置', href: '/admin/site', capability: 'site.manage', icon: 'site' },
      { label: '语言', href: '/admin/languages', capability: 'language.manage', icon: 'language' },
    ],
  },
  {
    label: '内容管理',
    links: (Object.keys(contentIcons) as (keyof typeof contentIcons)[]).map((kind) => ({
      label: contentKinds[kind], href: `/admin/content/${kind}`, capability: 'content.read', icon: contentIcons[kind],
    })),
  },
  {
    label: '留资管理',
    links: (Object.keys(leadIcons) as LeadType[]).map((type) => ({
      label: leadTypes[type], href: `/admin/leads/${type}`, capability: 'leads.read', icon: leadIcons[type],
    })),
  },
  {
    label: '系统管理',
    links: [{ label: '账号', href: '/admin/users', capability: 'users.manage', icon: 'users' }],
  },
]

/**
 * 对齐默认页面与详细编辑页的导航高亮，保持浏览器地址不变。
 * @param pathname 当前后台路径。
 * @param session 当前经过验证的账号会话。
 * @returns 导航所属页面的路径。
 */
function navigationPath(pathname: string, session: Session): string {
  const normalized = pathname.replace(/\/$/, '')
  if (normalized === '/admin') return allowed(session, 'site.manage') ? '/admin/site' : '/admin/content/page'
  if (normalized === '/admin/content') return '/admin/content/page'
  if (normalized === '/admin/content/site_config' || normalized.startsWith('/admin/content/site_config/')) return '/admin/site'
  return normalized
}

/**
 * 判断导航条目是否对应当前的列表或内容编辑页。
 * @param current 当前页面对应的导航路径。
 * @param href 导航条目的路径。
 * @returns 当前条目是否应高亮。
 */
function activeLink(current: string, href: string): boolean {
  return current === href || current.startsWith(`${href}/`)
}

/**
 * 输出经权限筛选并分组的管理端导航。
 * @param groups 当前账号可访问的导航分组。
 * @param current 当前页面对应的导航路径。
 * @param navigate 保留未保存修改检查的导航函数。
 * @param label 侧栏或移动菜单的无障碍名称。
 * @returns 桌面和移动端共用的导航内容。
 */
function WorkspaceNavigation({ groups, current, navigate, label }: {
  groups: NavGroup[]; current: string; navigate: (path: string) => void; label: string
}) {
  return <nav className="workspace-nav" aria-label={label}>
    {groups.map((group) => <div className="workspace-nav-group" key={group.label}>
      <p className="workspace-nav-label">{group.label}</p>
      <ul>
        {group.links.map(({ href, label: linkLabel, icon }) => <li key={href}>
          <a href={href} aria-current={activeLink(current, href) ? 'page' : undefined} onClick={(event) => followLink(event, navigate)}>
            <AdminIcon name={icon} />
            <span>{linkLabel}</span>
          </a>
        </li>)}
      </ul>
    </div>)}
  </nav>
}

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
function AdminWorkspace() {
  const { path, navigate, setDirty } = useAdminNavigation()
  const confirmAction = useConfirmation()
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

  useEffect(() => {
    /**
     * 焦点或点按离开移动菜单时关闭面板。
     * @param event 文档接收的焦点或指针事件。
     * @returns {void} 无返回值。
     */
    function closeOutside(event: Event): void {
      const menu = mobileMenu.current
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false
    }

    /**
     * 通过 Escape 关闭移动菜单并将焦点还给入口。
     * @param event 文档接收的按键事件。
     * @returns {void} 无返回值。
     */
    function closeOnEscape(event: KeyboardEvent): void {
      const menu = mobileMenu.current
      if (!menu?.open || event.key !== 'Escape') return
      event.preventDefault()
      menu.open = false
      menu.querySelector('summary')?.focus()
    }

    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [])

  /**
   * 退出当前会话，服务端失败时留在工作区并明确提示。
   * @param session 当前经过验证的账号会话。
   * @param trigger 退出操作按钮，用于取消时还原焦点。
   * @returns 请求完成后结束。
   */
  async function logOut(session: Session, trigger: HTMLButtonElement): Promise<void> {
    const confirmed = await confirmAction({
      title: '退出登录',
      description: '退出后需要重新登录，未保存的编辑将丢失。',
      actionLabel: '退出登录',
      danger: true,
      trigger,
    })
    if (!confirmed) return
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

  if (login.busy) return <main className="session-check"><p role="status">正在验证会话…</p></main>
  if (!login.session) return <LoginPage loggedIn={(session) => {
    navigate(returnPath(path), true)
    setLogin({ busy: false, session })
  }} connectionError={login.error} retry={() => {
    setLogin({ busy: true })
    setCheckVersion((value) => value + 1)
  }} />

  const session = login.session
  const selected = resolvePage({ pathname: target.pathname, search: target.searchParams, session, navigate, setDirty })
  const current = navigationPath(target.pathname, session)
  const groups = navigationGroups.map((group) => ({ ...group, links: group.links.filter((link) => allowed(session, link.capability)) }))
    .filter((group) => group.links.length > 0)
  const activeGroup = groups.find((group) => group.links.some(({ href }) => activeLink(current, href)))
  const displayName = session.user.displayName || session.user.login
  const avatar = Array.from(displayName.trim())[0]?.toUpperCase()
  return (
    <div className="workspace">
      <a className="skip-link" href="#workspace-main">跳到主要内容</a>
      <aside className="side-nav">
        <WorkspaceBrand />
        <WorkspaceNavigation groups={groups} current={current} navigate={navigate} label="后台功能" />
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <details ref={mobileMenu} className="mobile-nav">
            <summary><AdminIcon name="menu" /><span className="visually-hidden">后台功能</span></summary>
            <WorkspaceNavigation groups={groups} current={current} navigate={navigate} label="移动端后台功能" />
          </details>
          <div className="workspace-context">
            <span className="workspace-context-label">{activeGroup?.label ?? '管理后台'}</span>
            <div className="mobile-brand"><WorkspaceBrand /></div>
          </div>
          <div className="account-tools">
            <div className="workspace-profile" title={displayName}>
              <span className="workspace-avatar" aria-hidden="true">{avatar}</span>
              <div className="workspace-profile-label">
                <strong>{displayName}</strong>
                <small>{session.user.role === 'admin' ? '管理员' : '内容编辑'}</small>
              </div>
            </div>
            <button type="button" className="quiet workspace-signout" onClick={(event) => void logOut(session, event.currentTarget)} disabled={signout.busy}>
              <AdminIcon name="logout" /><span>{signout.busy ? '正在退出…' : '退出登录'}</span>
            </button>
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

/**
 * 为登录及工作区中的管理操作提供统一确认弹窗。
 * @returns 带确认上下文的管理台。
 */
export default function App() {
  return <ConfirmationProvider><AdminWorkspace /></ConfirmationProvider>
}
