/**
 * 管理端数据读取和 UTC 时间的共享工具。
 */
import { useEffect, useState } from 'react'
import { api, messageFor } from './api'

type LoadState<T> = { key: string; data?: T; error?: string; pending: boolean }

/**
 * 读取路径对应的业务数据并忽略已离开的页面请求。
 * @param path 要请求的后台 API 相对路径。
 * @returns 加载状态和刷新方法。
 */
export function useLoad<T>(path: string | null) {
  const [version, setVersion] = useState(0)
  const key = `${path}\n${version}`
  const [state, setState] = useState<LoadState<T>>({ key, pending: true })

  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    api<T>(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ key, data, pending: false })
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setState({ key, error: messageFor(error), pending: false })
    })
    return () => controller.abort()
  }, [path, key])

  return { ...(state.key === key && path ? state : { key, pending: Boolean(path) }), reload: () => setVersion((value) => value + 1) }
}

/**
 * 将有效的 API 时间格式化为统一 UTC 显示。
 * @param value API 返回的日期时间。
 * @returns UTC 日期时间或空值占位。
 */
export function timestamp(value?: string): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.valueOf())) return '—'
  return date.toISOString().slice(0, 19).replace('T', ' ')
}
