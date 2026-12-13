/**
 * 提供管理台业务操作使用的异步确认接口。
 */
import { createContext, useContext } from 'react'

export type ConfirmationRequest = { title: string; description: string; actionLabel: string; danger?: boolean; trigger?: HTMLElement }

export const ConfirmationContext = createContext<((request: ConfirmationRequest) => Promise<boolean>) | null>(null)

/**
 * 读取当前工作台的确认方法。
 * @returns 展示指定动作并返回用户确认结果的方法。
 */
export function useConfirmation() {
  const confirm = useContext(ConfirmationContext)
  if (!confirm) throw new Error('工作台缺少操作确认组件。')
  return confirm
}
