/**
 * 从真实触发按钮验证自研下拉的键盘、定位与禁用行为。
 */
import { useState } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SelectField } from '../../src/select'

const choices = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'ja', label: '日本語', disabled: true },
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Español' },
  { value: 'fr', label: 'Français' },
]

/**
 * 模拟以受控值驱动的工作台表单。
 * @param props 模拟提交期间的父级禁用状态。
 * @returns 可交互的表单和外部控件。
 */
function Example({ disabled = false }: { disabled?: boolean }) {
  const [value, change] = useState('zh-CN')
  return <>
    <fieldset disabled={disabled}>
      <SelectField label="语言" value={value} options={choices} onValueChange={change} />
    </fieldset>
    <button type="button">其他操作</button>
  </>
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('方向键跳过禁用选项，Escape 放弃，Enter 提交当前高亮选项', () => {
  render(<Example />)
  const trigger = screen.getByRole('combobox', { name: '语言' })
  trigger.focus()
  fireEvent.keyDown(trigger, { key: 'ArrowDown' })
  fireEvent.keyDown(trigger, { key: 'ArrowDown' })
  const english = screen.getByRole('option', { name: 'English' })
  expect(trigger.getAttribute('aria-activedescendant')).toBe(english.id)
  expect(english.getAttribute('aria-selected')).toBe('false')
  expect(screen.getByRole('option', { name: '日本語' }).getAttribute('aria-disabled')).toBe('true')
  fireEvent.keyDown(trigger, { key: 'Escape' })
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(trigger.textContent).toBe('简体中文')
  expect(document.activeElement).toBe(trigger)

  fireEvent.keyDown(trigger, { key: 'Home' })
  fireEvent.keyDown(trigger, { key: 'End' })
  fireEvent.keyDown(trigger, { key: 'Enter' })
  expect(trigger.textContent).toBe('Français')
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
})

test('输入文字可定位长列表中的选项，Tab 正常离开且放弃未提交的高亮', () => {
  render(<Example />)
  const trigger = screen.getByRole('combobox', { name: '语言' })
  fireEvent.keyDown(trigger, { key: 'f' })
  expect(trigger.getAttribute('aria-activedescendant')).toBe(screen.getByRole('option', { name: 'Français' }).id)
  fireEvent.keyDown(trigger, { key: 'Tab' })
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(trigger.textContent).toBe('简体中文')
})

test('视口下方空间不足时上翻，点击外部收起，选项可以用指针提交', () => {
  render(<Example />)
  const trigger = screen.getByRole('combobox', { name: '语言' })
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(90, window.innerHeight - 72, 144, 44))

  fireEvent.click(trigger)
  const list = screen.getByRole('listbox', { name: '语言' })
  expect(list.style.bottom).toBe('78px')
  expect(list.style.top).toBe('')
  fireEvent.pointerDown(screen.getByRole('button', { name: '其他操作' }))
  expect(screen.queryByRole('listbox')).toBeNull()

  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('option', { name: 'Español' }))
  expect(trigger.textContent).toBe('Español')
  expect(document.activeElement).toBe(trigger)
})

test('父级表单禁用时，已展开的选项也不能继续提交', async () => {
  const view = render(<Example />)
  const trigger = screen.getByRole('combobox', { name: '语言' })
  fireEvent.click(trigger)
  const english = screen.getByRole('option', { name: 'English' })
  view.rerender(<Example disabled />)
  fireEvent.click(english)
  expect(trigger.textContent).toBe('简体中文')
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())

  view.rerender(<Example />)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
})

test('手机放大并平移后，菜单大小与位置仍受视觉视口限制', () => {
  vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { width: 180, height: 280, offsetLeft: 250, offsetTop: 400 }))
  render(<Example />)
  const trigger = screen.getByRole('combobox', { name: '语言' })
  vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(300, 590, 200, 44))

  fireEvent.click(trigger)
  const list = screen.getByRole('listbox', { name: '语言' })
  expect(list.style.left).toBe('262px')
  expect(list.style.width).toBe('156px')
  expect(list.style.maxHeight).toBe('172px')
})
