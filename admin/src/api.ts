/**
 * 以同源 HTTP 接口读取后台业务数据、处理会话错误及安全下载文件。
 */
type Envelope<T> = { data: T; error?: { code?: string; message?: string; fields?: Record<string, string> }; requestId?: string }
export const adminApiPath = '/api/v1/admin'

export class ApiError extends Error {
  readonly status: number
  readonly fields: Record<string, string>
  readonly code?: string

  /**
   * 保留可定位到表单字段的服务端错误。
   * @param status HTTP 状态代码。
   * @param message 可显示的提示内容。
   * @param fields 字段路径与错误说明。
   * @param code 服务端稳定的错误标识。
   */
  constructor(status: number, message: string, fields: Record<string, string> = {}, code?: string) {
    super(message)
    this.status = status
    this.fields = fields
    this.code = code
  }
}

/**
 * 创建同源请求，并只对非登录写入附加调用方提供的 CSRF 标识。
 * @param path 管理端 API 下的相对路径。
 * @param options Fetch 选项。
 * @param csrfToken 会话绑定的 CSRF 标识。
 * @returns 返回已验证 HTTP 状态的响应。
 */
async function request(path: string, options: RequestInit, csrfToken?: string): Promise<Response> {
  const headers = new Headers(options.headers)
  if (options.body && typeof options.body === 'string') headers.set('Content-Type', 'application/json')
  if (csrfToken) headers.set('X-CSRF-Token', csrfToken)
  let response: Response
  try {
    response = await fetch(`${adminApiPath}${path}`, { ...options, headers, credentials: 'same-origin', cache: 'no-store' })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new ApiError(0, '无法连接服务，请检查网络后重试。')
  }
  if (response.ok) return response
  const data = await response.json().catch(() => null) as Envelope<unknown> | null
  if (response.status === 401 && path !== '/auth/login' && path !== '/me') {
    window.dispatchEvent(new Event('admin:session-expired'))
  }
  const fallback = response.status === 403 ? '当前账号没有此项操作权限。' : '请求失败，请稍后重试。'
  throw new ApiError(response.status, data?.error?.message || fallback, data?.error?.fields, data?.error?.code)
}

/**
 * 读取 JSON 响应中的业务数据。
 * @param path 管理端 API 下的相对路径。
 * @param options Fetch 选项。
 * @param csrfToken 会话绑定的 CSRF 标识。
 * @returns 响应内的业务数据。
 */
export async function api<T>(path: string, options: RequestInit = {}, csrfToken?: string): Promise<T> {
  const response = await request(path, options, csrfToken)
  if (response.status === 204) return undefined as T
  const data = await response.json() as Envelope<T>
  return data.data
}

/**
 * 带登录 cookie 下载当前筛选结果并释放临时下载地址。
 * @param path 导出 API 相对路径。
 * @param filename 下载时展示的文件名。
 * @returns 文件进入浏览器下载队列后完成。
 */
export async function downloadExport(path: string, filename: string): Promise<void> {
  const response = await request(path, {})
  const url = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * 将筛选值编码到 URL，省略空值。
 * @param values 查询字段与原始值。
 * @returns 带前导问号的查询字符串或空串。
 */
export function query(values: Record<string, string | number>): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(values)) {
    if (value !== '') params.set(key, String(value))
  }
  return params.size ? `?${params}` : ''
}

/**
 * 取得当前请求错误中适合直接显示的说明。
 * @param error 捕获的失败对象。
 * @returns 错误说明。
 */
export function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : '操作未完成，请重试。'
}
