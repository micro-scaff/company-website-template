/**
 * 后台使用的业务类型、栏目元数据和表单初始值。
 */
export type Role = 'admin' | 'editor'
export type Account = { id: string; login: string; displayName: string; role: Role; enabled: boolean }
export type Session = { user: Account; csrfToken: string; capabilities: string[] }
export type Language = { code: string; displayName: string; enabled: boolean; sortOrder: number; direction: 'ltr' | 'rtl' }
export type Languages = { defaultLocale: string; languages: Language[] }
export type Page<T> = { items: T[]; page: number; pageSize: number; total: number }
export type NavigationItem = { key: string; label: string; href: string; target: string; enabled: boolean; sortOrder: number }
export type ModuleItem = { title: string; body: string; assetId: string; href: string; contentId: string }
export type Module = {
  id: string; type: string; title: string; body: string; assetId: string; mobileAssetId: string
  linkLabel: string; href: string; sortOrder: number; enabled: boolean; items: ModuleItem[]
}
export type ContactEntry = {
  name?: string; region?: string; phone?: string; email?: string; address?: string; mapUrl?: string; qrId?: string
}
export type Payload = {
  title: string; summary: string; body: string; seoTitle: string; seoDescription: string
  sortOrder: number; coverId: string; coverAlt: string; categoryId: string; open: boolean
  fields: Record<string, string>; modules: Module[]; navigation: NavigationItem[]; dictionary: Record<string, string>
  contacts?: ContactEntry[]
}
export type Publication = { id: string; draftRevision: number; payload: Payload; publishedAt: string }
export type Draft = {
  id: string; kind: ContentKind; key: string; locale: string; revision: number; payload: Payload
  publication?: Publication; status?: string
}
export type ContentEntry = { id: string; kind: ContentKind; key: string; locale: string; status: string; updatedAt: string; title: string }
export type Media = { id: string; width: number; height: number; size: number; mimeType: string }
export type Lead = {
  id: string; type: LeadType; createdAt: string; locale: string; sourcePath: string; relatedId?: string
  name: string; phone?: string; email?: string; company?: string; country?: string; intent?: string
  message?: string; privacyAccepted?: boolean
}

export const contentKinds = {
  page: '固定页面', service: '业务介绍', product: '产品中心', article: '新闻资讯', category: '新闻分类',
  job: '招聘岗位', site_config: '站点配置', ui_dictionary: '界面词典',
} as const
export type ContentKind = keyof typeof contentKinds

export const leadTypes = { consultation: '快速咨询', partnership: '合作申请', application: '应聘登记' } as const
export type LeadType = keyof typeof leadTypes

export const fixedPages = { home: '首页', about: '关于我们', contact: '联系我们', partners: '合作', careers: '招聘' } as const
export const siteSections = {
  home: '首页', services: '业务介绍', products: '产品中心', about: '关于我们',
  news: '新闻资讯', contact: '联系我们', partners: '合作', careers: '招聘',
} as const

export const emptyPayload: Payload = {
  title: '', summary: '', body: '', seoTitle: '', seoDescription: '', sortOrder: 0, coverId: '', coverAlt: '',
  categoryId: '', open: true, fields: {}, modules: [], navigation: [], dictionary: {},
}

export const statusNames: Record<string, string> = {
  empty: '未录入', missing: '未录入', unpublished: '已下架', draft: '草稿', published: '已发布',
  changed: '有未发布修改', dirty: '有未发布修改', updated: '有未发布修改',
}
