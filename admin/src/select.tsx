/**
 * 管理台自研单选下拉框，统一处理受控值、键盘导航和浮层定位。
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import './select.css'

type Choice = { value: string; label: string; disabled?: boolean }
type Position = { left: number; width: number; maxHeight: number; top?: number; bottom?: number }
type Popup = { active: string; position: Position }

const viewportInset = 12
const popupGap = 6
const rowHeight = 44
const typeAheadPause = 600

/**
 * 依据可用视口空间为菜单选择方向、宽度和滚动高度。
 * @param trigger 当前下拉按钮。
 * @param optionCount 菜单选项数量。
 * @returns 当按钮已离开视口时返回空值，否则返回浮层位置。
 */
function positionFor(trigger: HTMLButtonElement, optionCount: number): Position | null {
  const anchor = trigger.getBoundingClientRect()
  const viewport = window.visualViewport
  const layoutWidth = document.documentElement.clientWidth || window.innerWidth
  const layoutHeight = document.documentElement.clientHeight || window.innerHeight
  const viewportWidth = viewport?.width || layoutWidth
  const viewportHeight = viewport?.height || layoutHeight
  const viewportLeft = viewport?.offsetLeft ?? 0
  const viewportTop = viewport?.offsetTop ?? 0
  const viewportRight = viewportLeft + viewportWidth
  const viewportBottom = viewportTop + viewportHeight
  if (anchor.bottom < viewportTop || anchor.top > viewportBottom || anchor.right < viewportLeft || anchor.left > viewportRight) return null
  if (viewportWidth <= viewportInset * 2) return null

  const width = Math.min(viewportWidth - viewportInset * 2, Math.max(anchor.width, 168))
  const left = Math.min(Math.max(anchor.left, viewportLeft + viewportInset), viewportRight - width - viewportInset)
  const desiredHeight = Math.min(320, optionCount * rowHeight + 12)
  const below = viewportBottom - anchor.bottom - popupGap - viewportInset
  const above = anchor.top - viewportTop - popupGap - viewportInset
  const available = Math.max(above, below)
  if (available <= 0) return null
  const maxHeight = Math.min(desiredHeight, available)
  const openAbove = below < desiredHeight && above > below
  return openAbove
    ? { left, width, maxHeight, bottom: layoutHeight - anchor.top + popupGap }
    : { left, width, maxHeight, top: anchor.bottom + popupGap }
}

/**
 * 将管理表单的单选值映射为可访问且受控的下拉框。
 * @param props 可见标签、当前值、选项和提交回调，以及可选提示和错误文本。
 * @returns 下拉触发按钮与按需挂载的选项列表。
 */
export function SelectField({ label, value, onValueChange, options, className, disabled, placeholder = '请选择', hint, error }: {
  label: string
  value: string
  onValueChange: (value: string) => void
  options: readonly Choice[]
  className?: string
  disabled?: boolean
  placeholder?: string
  hint?: string
  error?: string
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLUListElement>(null)
  const typed = useRef({ value: '', time: 0 })
  const [popup, setPopup] = useState<Popup | null>(null)
  const available = options.filter((option) => !option.disabled)
  const isDisabled = disabled || available.length === 0
  const hasPopup = popup !== null
  const expanded = hasPopup && !isDisabled
  const selected = options.find((option) => option.value === value)
  const itemIndex = expanded ? options.findIndex((option) => !option.disabled && option.value === popup?.active) : -1
  const listId = `${id}-list`
  const descriptionId = hint || error ? `${id}-description` : undefined

  const close = useCallback(function close(): void {
    setPopup(null)
    typed.current = { value: '', time: 0 }
  }, [])

  useEffect(() => {
    const button = trigger.current
    if (!hasPopup || !button) return
    let frame = 0

    /**
     * 在视口或禁用状态变化后重新定位浮层。
     * @param event 可选滚动或尺寸变化事件。
     * @returns {void} 无返回值。
     */
    function reposition(event?: Event): void {
      if (event?.target instanceof Node && menu.current?.contains(event.target)) return
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        const position = button && !button.matches(':disabled') ? positionFor(button, options.length) : null
        if (position) setPopup((previous) => previous && { ...previous, position })
        else close()
      })
    }

    /**
     * 点击菜单和原控件以外的区域时收起列表。
     * @param event 指针按下事件。
     * @returns {void} 无返回值。
     */
    function dismissOutside(event: PointerEvent): void {
      if (event.target instanceof Node && !button?.contains(event.target) && !menu.current?.contains(event.target)) close()
    }

    const observer = new MutationObserver(() => {
      if (button.matches(':disabled')) close()
    })
    observer.observe(button, { attributes: true, attributeFilter: ['disabled'] })
    for (let ancestor = button.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (ancestor instanceof HTMLFieldSetElement) observer.observe(ancestor, { attributes: true, attributeFilter: ['disabled'] })
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    window.addEventListener('blur', close)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    const viewport = window.visualViewport
    viewport?.addEventListener('resize', reposition)
    viewport?.addEventListener('scroll', reposition)
    return () => {
      observer.disconnect()
      document.removeEventListener('pointerdown', dismissOutside, true)
      window.removeEventListener('blur', close)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
      viewport?.removeEventListener('resize', reposition)
      viewport?.removeEventListener('scroll', reposition)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [close, hasPopup, options.length])

  useEffect(() => {
    const list = menu.current
    if (!list || itemIndex < 0) return
    const item = list.children.item(itemIndex)
    if (!(item instanceof HTMLElement)) return
    const visibleTop = list.scrollTop
    const visibleBottom = visibleTop + list.clientHeight
    if (item.offsetTop < visibleTop) list.scrollTop = item.offsetTop
    else if (item.offsetTop + item.offsetHeight > visibleBottom) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight
  }, [itemIndex])

  /**
   * 打开列表或移到目标选项，实际值在提交前保持不变。
   * @param target 当前应高亮的选项。
   * @returns {void} 无返回值。
   */
  function highlight(target: Choice | undefined): void {
    const button = trigger.current
    if (!button || button.matches(':disabled') || !target) return
    const position = popup?.position ?? positionFor(button, options.length)
    if (position) setPopup({ active: target.value, position })
  }

  /**
   * 提交一个可用的选项，保留或恢复触发按钮的焦点。
   * @param option 用户确认的选项。
   * @returns {void} 无返回值。
   */
  function commit(option: Choice | undefined): void {
    const button = trigger.current
    if (!button || button.matches(':disabled') || !option || option.disabled) return
    close()
    button.focus()
    if (option.value !== value) onValueChange(option.value)
  }

  /**
   * 支持打开、移动高亮、首尾定位、文字匹配、提交及取消。
   * @param event 触发按钮的键盘事件。
   * @returns {void} 无返回值。
   */
  function handleKeys(event: KeyboardEvent<HTMLButtonElement>): void {
    const { key } = event
    const current = available.findIndex((option) => option.value === (popup?.active ?? value))
    if (key === 'Tab') {
      close()
      return
    }
    if (key === 'Escape' && expanded) {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault()
      const delta = key === 'ArrowDown' ? 1 : -1
      const boundary = delta > 0 ? 0 : available.length - 1
      const next = current < 0 ? boundary : !expanded ? current : Math.min(Math.max(current + delta, 0), available.length - 1)
      highlight(available[next])
      return
    }
    if (key === 'Home' || key === 'End') {
      event.preventDefault()
      highlight(key === 'Home' ? available[0] : available.at(-1))
      return
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      if (expanded) commit(available[current])
      else highlight(available[Math.max(current, 0)])
      return
    }
    if (key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) return
    const letter = key.toLocaleLowerCase()
    const prefix = event.timeStamp - typed.current.time < typeAheadPause ? typed.current.value + letter : letter
    typed.current = { value: prefix, time: event.timeStamp }
    const search = [...prefix].every((character) => character === letter) ? letter : prefix
    const start = search.length > 1 ? Math.max(current, 0) : current + 1
    const match = [...available.slice(start), ...available.slice(0, start)]
      .find((option) => option.label.toLocaleLowerCase().startsWith(search))
    if (match) {
      event.preventDefault()
      highlight(match)
    }
  }

  return <div className={['field', 'admin-select-field', className].filter(Boolean).join(' ')}>
    <label htmlFor={id} id={`${id}-label`}>{label}</label>
    <button id={id} ref={trigger} type="button" role="combobox" className="admin-select-trigger"
      aria-labelledby={`${id}-label`} aria-describedby={descriptionId} aria-invalid={error ? true : undefined}
      aria-expanded={expanded} aria-controls={expanded ? listId : undefined}
      aria-activedescendant={itemIndex < 0 ? undefined : `${listId}-${itemIndex}`} disabled={isDisabled}
      onKeyDown={handleKeys} onBlur={(event) => {
        if (event.relatedTarget && !menu.current?.contains(event.relatedTarget)) close()
      }} onClick={(event) => {
        if (expanded) close()
        else {
          event.currentTarget.focus()
          highlight(available.find((option) => option.value === value) ?? available[0])
        }
      }}>
      <span className="admin-select-value" data-placeholder={!selected || undefined} title={selected?.label}>{selected?.label ?? placeholder}</span>
      <span className="admin-select-chevron" aria-hidden="true" />
    </button>
    {descriptionId && <small className={error ? 'field-error' : undefined} id={descriptionId}>{error ?? hint}</small>}
    {expanded && popup && createPortal(
      <ul id={listId} ref={menu} className="admin-select-menu" role="listbox" aria-labelledby={`${id}-label`} style={popup.position}
        onMouseDown={(event) => { if (event.button === 0) event.preventDefault() }}>
        {options.map((option, index) => <li key={option.value} id={`${listId}-${index}`} role="option"
          className="admin-select-option" aria-selected={option.value === value} aria-disabled={option.disabled || undefined}
          data-active={index === itemIndex || undefined} onPointerMove={(event) => {
            if (event.pointerType === 'mouse' && index !== itemIndex && !option.disabled) highlight(option)
          }} onClick={() => commit(option)}>
          <span>{option.label}</span><span className="admin-select-check" aria-hidden="true" />
        </li>)}
      </ul>, document.body,
    )}
  </div>
}
