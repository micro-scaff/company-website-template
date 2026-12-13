/**
 * 解析后台路径并协调应用内跳转、直接访问及未保存草稿保护。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'

/**
 * 返回登录后允许使用的站内后台路径。
 * @param value 未验证的返回路径。
 * @returns 绝对站内后台路径。
 */
export function safeAdminPath(value: string | null): string {
  if (!value || !value.startsWith('/admin/') || value.includes('\\')) return '/admin/'
  const target = new URL(value, window.location.origin)
  if (target.origin !== window.location.origin || !target.pathname.startsWith('/admin/') || target.pathname === '/admin/login') return '/admin/'
  return `${target.pathname}${target.search}`
}

/**
 * 在同源控制台链接上使用客户端导航，保留浏览器修饰键和新窗口行为。
 * @param event 发生的链接点击事件。
 * @param navigate 后台路由更新函数。
 * @returns {void} 无返回值。
 */
export function followLink(event: MouseEvent<HTMLAnchorElement>, navigate: (path: string) => void): void {
  if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  navigate(event.currentTarget.getAttribute('href') || '/admin/')
}

/**
 * 读取当前后台路径及查询。
 * @returns 客户端路由字符串。
 */
function currentPath(): string {
  return `${window.location.pathname}${window.location.search}`
}

/**
 * 当有本地改动时，请求使用者确认离开。
 * @param dirty 当前是否有尚未保存的编辑内容。
 * @returns 是否允许离开。
 */
function leaveAllowed(dirty: boolean): boolean {
  return !dirty || window.confirm('有尚未保存的修改，确定放弃修改并离开吗？')
}

/**
 * 在浏览器历史中维护后台路由，保护尚未保存的草稿。
 * @returns 当前路径、跳转方法和脏状态记录函数。
 */
export function useAdminNavigation() {
  const [path, setPath] = useState(currentPath)
  const pathRef = useRef(path)
  const dirty = useRef(false)

  useEffect(() => {
    /** 跟随前进或后退，未确认离开时恢复当前编辑地址。 */
    function onPopState() {
      if (!leaveAllowed(dirty.current)) {
        window.history.pushState(null, '', pathRef.current)
        return
      }
      dirty.current = false
      pathRef.current = currentPath()
      setPath(pathRef.current)
    }
    /** 将关闭标签页或刷新交给浏览器原生未保存提醒。 */
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!dirty.current) return
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('popstate', onPopState)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [])

  /**
   * 在应用内切换路径，登录重定向可替换历史并跳过草稿提示。
   * @param destination 目标后台相对地址。
   * @param force 是否为会话产生的历史替换。
   * @returns 是否完成导航。
   */
  const navigate = useCallback((destination: string, force = false): boolean => {
    if (destination === pathRef.current) return true
    if (!force && !leaveAllowed(dirty.current)) return false
    dirty.current = false
    if (force) window.history.replaceState(null, '', destination)
    else window.history.pushState(null, '', destination)
    pathRef.current = destination
    setPath(destination)
    return true
  }, [])

  /**
   * 记录当前页面是否存在未保存内容。
   * @param value 本地表单是否已修改。
   * @returns {void} 无返回值。
   */
  const setDirty = useCallback((value: boolean): void => {
    dirty.current = value
  }, [])

  return { path, navigate, setDirty }
}
