/**
 * 验证后台起始页面的计数按钮可以连续响应点击。
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import App from '../../src/App'

afterEach(cleanup)

test('计数从零开始并随每次点击递增', () => {
  render(<App />)

  fireEvent.click(screen.getByRole('button', { name: 'Count is 0' }))
  fireEvent.click(screen.getByRole('button', { name: 'Count is 1' }))

  expect(screen.getByRole('button', { name: 'Count is 2' })).toBeTruthy()
})
