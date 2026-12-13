/**
 * 验证共用操作确认弹窗的默认焦点、明确确认与取消流程。
 */
import { useState } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { ConfirmationProvider } from '../../src/confirmation'
import { useConfirmation } from '../../src/use-confirmation'

/**
 * 模拟工作台中需要明确确认的业务按钮。
 * @returns 供测试使用的操作入口和确认结果。
 */
function Example() {
  const confirm = useConfirmation()
  const [count, setCount] = useState(0)

  /**
   * 只有用户明确确认后才记录一次操作。
   * @param trigger 用户实际使用的操作按钮。
   * @returns 请求确认结束后的 Promise。
   */
  async function run(trigger: HTMLButtonElement): Promise<void> {
    if (await confirm({ title: '发布草稿', description: '当前语言会公开显示。', actionLabel: '确认发布', trigger })) setCount((value) => value + 1)
  }

  return <>
    <input aria-label="正文" />
    <button type="button" onClick={(event) => void run(event.currentTarget)}>发布</button>
    <output>次数 {count}</output>
  </>
}

afterEach(cleanup)

test('打开时先聚焦取消，Escape 放弃，确认按钮才执行操作', async () => {
  render(<ConfirmationProvider><Example /></ConfirmationProvider>)
  const trigger = screen.getByRole('button', { name: '发布' })
  screen.getByRole('textbox', { name: '正文' }).focus()
  fireEvent.click(trigger)
  const dialog = await screen.findByRole('dialog', { name: '发布草稿' })
  expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: '取消' }))
  fireEvent.keyDown(dialog, { key: 'Escape' })
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('次数 0')).toBeTruthy()
  expect(document.activeElement).toBe(trigger)

  fireEvent.click(trigger)
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '确认发布' }))
  expect(await screen.findByText('次数 1')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
})
