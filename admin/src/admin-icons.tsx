/**
 * 管理台布局使用的统一线性图标。
 */
import type { ReactNode } from 'react'

const paths = {
  brand: <><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M3.5 9h17M9 9v11.5M12.5 13h4.5M12.5 16.5H15" /></>,
  site: <><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><path d="M3.5 9h17M7 12.5h4M7 15.5h7" /></>,
  language: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.1 2.3 3.2 5.1 3.2 8.5S14.1 18.2 12 20.5c-2.1-2.3-3.2-5.1-3.2-8.5s1.1-6.2 3.2-8.5Z" /></>,
  page: <><path d="M14 3.5H7.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V8Z" /><path d="M14 3.5V8h4.5M8.5 12h7M8.5 15.5h5" /></>,
  service: <><rect x="3.5" y="7" width="17" height="12.5" rx="2" /><path d="M9 7V5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v2M3.5 12.5h17M10 12.5v2h4v-2" /></>,
  product: <><path d="m12 3.5 8 4.25v8.5l-8 4.25-8-4.25v-8.5Z" /><path d="m4 7.75 8 4.25 8-4.25M12 12v8.5M8 5.6l8 4.25" /></>,
  article: <><rect x="4" y="4.5" width="16" height="15" rx="2" /><path d="M7.5 8.5h4v4h-4zM14.5 8.5h2M14.5 12.5h2M7.5 16h9" /></>,
  category: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
  job: <><rect x="5" y="5.5" width="14" height="15" rx="2" /><path d="M9 5.5V4a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v1.5M8.5 11l1.3 1.3 2.2-2.2M8.5 16h7" /></>,
  dictionary: <><path d="M12 6a8 8 0 0 0-8.5-1.2V18.5A8 8 0 0 1 12 20a8 8 0 0 1 8.5-1.5V4.8A8 8 0 0 0 12 6Zm0 0v14" /><path d="M7 9h2M15 9h2M7 12.5h2M15 12.5h2" /></>,
  consultation: <><path d="M20 11.5a7.75 7.75 0 0 1-8 7.5 8.5 8.5 0 0 1-2.5-.4l-5 1.4 1.1-3.3A7.2 7.2 0 0 1 4 11.5 7.75 7.75 0 0 1 12 4a7.75 7.75 0 0 1 8 7.5Z" /><path d="M8.5 11.5h.1m3.4 0h.1m3.4 0h.1" /></>,
  partnership: <><path d="m9.8 14.2 4.4-4.4M8.1 15.9 6.9 17.1a3.2 3.2 0 0 1-4.5-4.5l3.8-3.8a3.2 3.2 0 0 1 4.5 0M15.9 8.1l1.2-1.2a3.2 3.2 0 0 1 4.5 4.5l-3.8 3.8a3.2 3.2 0 0 1-4.5 0" /></>,
  application: <><rect x="4" y="6" width="16" height="12" rx="2" /><path d="m4.5 7 7.5 5 7.5-5" /></>,
  users: <><circle cx="10" cy="9" r="3" /><path d="M4 19v-1a3.5 3.5 0 0 1 3.5-3.5h5A3.5 3.5 0 0 1 16 18v1M17 6.5a2.8 2.8 0 0 1 0 5.5M18 15a3.5 3.5 0 0 1 2.5 3.4v.6" /></>,
  menu: <path d="M4.5 6.5h15m-15 5.5h15m-15 5.5h15" />,
  chevron: <path d="m8 10 4 4 4-4" />,
  logout: <><path d="M11 4.5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h5M9 12h11m-4-4 4 4-4 4" /></>,
  eye: <><path d="M3.5 12S6.5 6.5 12 6.5 20.5 12 20.5 12 17.5 17.5 12 17.5 3.5 12 3.5 12Z" /><circle cx="12" cy="12" r="2.25" /></>,
  eyeOff: <><path d="m5 5 14 14M9 7a8 8 0 0 1 3-.5c5.5 0 8.5 5.5 8.5 5.5a12 12 0 0 1-2.2 2.7M6.6 8.6A13 13 0 0 0 3.5 12s3 5.5 8.5 5.5c1.1 0 2.1-.2 3-.6" /></>,
} satisfies Record<string, ReactNode>

export type AdminIconName = keyof typeof paths

/**
 * 输出与相邻正文或按钮名称配对的装饰图标。
 * @param name 图标名称。
 * @returns 不重复播报的线性 SVG 图标。
 */
export function AdminIcon({ name }: { name: AdminIconName }) {
  return <svg className="admin-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>
}
