/**
 * 自研工作台确认弹窗，使用原生模态层管理焦点、遮挡和返回位置。
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ConfirmationContext } from './use-confirmation'
import type { ConfirmationRequest } from './use-confirmation'
import './confirmation.css'

/**
 * 向工作台页面提供共用的操作确认弹窗。
 * @param props 使用同一确认入口的工作台内容。
 * @returns 带确认上下文的工作台及模态层。
 */
export function ConfirmationProvider({ children }: { children: ReactNode }) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const resolve = useRef<((confirmed: boolean) => void) | null>(null)
  const [request, setRequest] = useState<ConfirmationRequest | null>(null)

  const confirm = useCallback(function confirm(prompt: ConfirmationRequest) {
    if (resolve.current) return Promise.resolve(false)
    return new Promise<boolean>((complete) => {
      resolve.current = complete
      setRequest(prompt)
    })
  }, [])

  useLayoutEffect(() => {
    const surface = dialog.current
    if (!request || !surface) return
    const previous = request.trigger ?? document.activeElement
    const native = typeof surface.showModal === 'function'
    if (native) surface.showModal()
    else surface.setAttribute('open', '')
    cancel.current?.focus()
    return () => {
      if (native) surface.close()
      else surface.removeAttribute('open')
      if (previous instanceof HTMLElement && previous.isConnected && !previous.matches(':disabled')) previous.focus({ preventScroll: true })
    }
  }, [request])

  /**
   * 关闭弹窗并将确认结果交回发起操作的页面。
   * @param accepted 用户是否确认执行当前动作。
   * @returns {void} 无返回值。
   */
  const finish = useCallback(function finish(accepted: boolean): void {
    const complete = resolve.current
    if (!complete) return
    resolve.current = null
    setRequest(null)
    complete(accepted)
  }, [])

  useEffect(() => {
    /**
     * 页面或会话被外部事件切换时取消当前尚未确认的操作。
     * @returns {void} 无返回值。
     */
    function dismiss() {
      finish(false)
    }
    window.addEventListener('popstate', dismiss)
    window.addEventListener('admin:session-expired', dismiss)
    return () => {
      window.removeEventListener('popstate', dismiss)
      window.removeEventListener('admin:session-expired', dismiss)
      resolve.current?.(false)
      resolve.current = null
    }
  }, [finish])

  return <ConfirmationContext.Provider value={confirm}>
    {children}
    <dialog ref={dialog} className="admin-confirm" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
      onCancel={(event) => { event.preventDefault(); finish(false) }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.preventDefault(); finish(false) }
      }} onClick={(event) => {
        if (event.target === event.currentTarget) finish(false)
      }}>
      {request && <section className="admin-confirm-content">
        <h2 id={`${id}-title`}>{request.title}</h2>
        <p id={`${id}-description`}>{request.description}</p>
        <div className="admin-confirm-actions">
          <button ref={cancel} type="button" onClick={() => finish(false)}>取消</button>
          <button type="button" className={request.danger ? 'admin-confirm-danger' : 'primary'}
            onClick={() => finish(true)}>{request.actionLabel}</button>
        </div>
      </section>}
    </dialog>
  </ConfirmationContext.Provider>
}
