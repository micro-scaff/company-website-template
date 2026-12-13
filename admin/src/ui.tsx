/**
 * 管理端共用表单、反馈、可取消的数据请求和分页控件。
 */
import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode, Ref, TextareaHTMLAttributes } from 'react'
import type { Page } from './model'

/**
 * 显示带可见标签及就近反馈的输入框。
 * @param props 标签、帮助文案和原生输入属性。
 * @returns 表单字段。
 */
export function Field({ label, hint, error, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  label: string; hint?: string; error?: string
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input {...props} id={id} aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${id}-message` : undefined} />
      {(error || hint) && <small className={error ? 'field-error' : undefined} id={`${id}-message`}>{error || hint}</small>}
    </div>
  )
}

/**
 * 显示有标签及说明的多行文本字段。
 * @param props 标签、帮助文案和原生输入属性。
 * @returns 多行表单字段。
 */
export function TextArea({ label, hint, error, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string; hint?: string; error?: string; ref?: Ref<HTMLTextAreaElement>
}) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <textarea {...props} id={id} aria-invalid={Boolean(error)} aria-describedby={hint || error ? `${id}-message` : undefined} />
      {(hint || error) && <small className={error ? 'field-error' : undefined} id={`${id}-message`}>{error || hint}</small>}
    </div>
  )
}

/**
 * 展示当前操作结果或需要重试的错误。
 * @param props 可选错误、反馈内容和重试动作。
 * @returns 状态区域，空状态时不渲染。
 */
export function Feedback({ error, status, retry }: { error?: string; status?: string; retry?: () => void }) {
  if (error) return <p className="feedback error" role="alert">{error}{retry && <button type="button" className="quiet" onClick={retry}>重试</button>}</p>
  return status ? <p className="feedback" role="status">{status}</p> : null
}

/**
 * 描述当前分页并提供相邻页操作。
 * @param props 分页结果和页码更新函数。
 * @returns 分页区域。
 */
export function Pagination({ result, change }: { result: Page<unknown>; change: (page: number) => void }) {
  const pageCount = Math.max(1, Math.ceil(result.total / Math.max(result.pageSize, 1)))
  return (
    <nav className="pagination" aria-label="分页">
      <span>共 {result.total} 条 · 第 {result.page} / {pageCount} 页</span>
      <button type="button" onClick={() => change(result.page - 1)} disabled={result.page <= 1}>上一页</button>
      <button type="button" onClick={() => change(result.page + 1)} disabled={result.page >= pageCount}>下一页</button>
    </nav>
  )
}

/**
 * 让宽表在窄屏上独立滚动并可用键盘聚焦。
 * @param props 内容和可访问的区域名称。
 * @returns 表格滚动区域。
 */
export function TableRegion({ label, children }: { label: string; children: ReactNode }) {
  return <div className="table-region" tabIndex={0} role="region" aria-label={label}>{children}</div>
}
