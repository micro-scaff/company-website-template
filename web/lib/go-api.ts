/**
 * 从配置的 Go 内部地址读取官网及预览数据。公开数据仅在同一次页面渲染中复用。
 */
import type { ContentKind } from "./site-paths";
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";

export type LeadKind = "consultation" | "partnership" | "application";
export type SiteLanguage = {
  code: string;
  displayName: string;
  enabled: boolean;
  sortOrder: number;
  direction: "ltr" | "rtl";
};
export type LanguageList = { defaultLocale: string; languages: SiteLanguage[] };
export type SiteNavigation = {
  key: string;
  label: string;
  href: string;
  target?: string;
  enabled: boolean;
  sortOrder: number;
};
export type ContentModule = {
  id: string;
  type: string;
  title?: string;
  body?: string;
  assetId?: string;
  mobileAssetId?: string;
  linkLabel?: string;
  href?: string;
  sortOrder?: number;
  enabled?: boolean;
  items?: { title?: string; body?: string; assetId?: string; href?: string; contentId?: string }[];
};
export type SiteContact = {
  name?: string;
  region?: string;
  phone?: string;
  email?: string;
  address?: string;
  mapUrl?: string;
  qrId?: string;
};
export type ContentPayload = {
  title?: string;
  summary?: string;
  body?: string;
  seoTitle?: string;
  seoDescription?: string;
  sortOrder?: number;
  coverId?: string;
  coverAlt?: string;
  categoryId?: string;
  open?: boolean;
  fields?: Record<string, string>;
  contacts?: SiteContact[];
  modules?: ContentModule[];
};
export type SiteData = {
  locale: string;
  brand: ContentPayload;
  navigation: SiteNavigation[];
  modules: ContentModule[];
  dictionary: Record<string, Record<string, string>>;
  availableLocales: string[];
  availableSections?: string[];
};
export type PublishedContent = {
  id: string;
  kind: ContentKind;
  key: string;
  locale: string;
  payload: ContentPayload;
  availableLocales: string[];
  publishedAt?: string;
};
export type Draft = {
  id: string;
  kind: ContentKind;
  key: string;
  locale: string;
  revision: number;
  payload: ContentPayload;
  publication?: { id: string; draftRevision: number; payload: ContentPayload; publishedAt: string };
};
export type Page<T> = { items: T[]; page: number; pageSize: number; total: number };
export type Sitemap = { entries: { path: string; locale: string; updatedAt?: string }[] };
export const sessionCookieName = "website_session";

/** Go 接口失败或不可达时的受控错误。 */
export class GoApiError extends Error {
  /**
   * 记录可用于路由判断的 HTTP 状态。
   * @param status 上游状态码或网络错误对应的 502。
   */
  constructor(readonly status: number) {
    super(`Go API returned ${status}`);
  }
}

/**
 * 读取并校验配置的 Go 内部来源。
 * @returns HTTP(S) 来源，未启用业务接入时返回 undefined。
 */
export function getApiOrigin() {
  const value = process.env.GO_API_INTERNAL_URL?.trim();
  if (!value) return undefined;
  if (!/^https?:\/\/[^/@?#\\\s]+\/?$/i.test(value) || !URL.canParse(value)) {
    throw new Error("GO_API_INTERNAL_URL 必须是仅含协议、主机与可选端口的 HTTP 或 HTTPS 地址。");
  }
  return new URL(value).origin;
}

/**
 * 发送仅指向已配置 Go 服务的请求。
 * @param path 已知 Go 路径以及经过 URLSearchParams 编码的查询参数。
 * @param init 允许显式传递的方法、正文和头部。
 * @returns Go 响应。连接失败时抛出受控错误。
 */
export async function requestGo(path: string, init?: RequestInit) {
  const origin = getApiOrigin();
  if (!origin || !path.startsWith("/") || path.startsWith("//")) throw new GoApiError(503);
  try {
    return await fetch(`${origin}${path}`, { ...init, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(8000) });
  } catch (error) {
    // Next 使用内部异常从预渲染切换到按请求读取数据。
    unstable_rethrow(error);
    throw new GoApiError(502);
  }
}

/**
 * 读取 Go 的 JSON 数据封套。
 * @param path Go 路径和查询参数。
 * @param cookie 预览请求可用的单个已知会话 cookie。
 * @returns 已解析的数据。
 */
export async function getGoData<T>(path: string, cookie?: string): Promise<T> {
  const headers = new Headers({ Accept: "application/json" });
  if (cookie) headers.set("Cookie", cookie);
  const response = await requestGo(path, { headers });
  if (!response.ok) throw new GoApiError(response.status);
  try {
    const payload = await response.json() as { data?: T };
    if (payload.data === undefined) throw new GoApiError(502);
    return payload.data;
  } catch {
    throw new GoApiError(502);
  }
}

/**
 * 读取已启用语言和默认语言。
 * @returns Go 公开语言列表。
 */
export const getPublicLanguages = cache(function getPublicLanguages() {
  return getGoData<LanguageList>("/api/v1/public/languages");
});

/**
 * 将网站语言的公开站点配置与字典一起读取。
 * @param locale 已校验的目标语言。
 * @returns 该语言下的品牌、导航、模块和字典。
 */
export const getPublicSite = cache(function getPublicSite(locale: string) {
  return getGoData<SiteData>(`/api/v1/public/site?${new URLSearchParams({ locale })}`);
});

/**
 * 读取已发布的单个公开内容。
 * @param kind 业务类型。
 * @param id 稳定 ID 或固定页面键。
 * @param locale 目标语言。
 * @returns 该语言的发布结果。
 */
export const getPublicContent = cache(function getPublicContent(kind: ContentKind, id: string, locale: string) {
  return getGoData<PublishedContent>(`/api/v1/public/content/${kind}/${encodeURIComponent(id)}?${new URLSearchParams({ locale })}`);
});

/**
 * 按稳定 ID 查询对当前语言仍公开的关联内容。
 * @param id 稳定内容 ID。
 * @param locale 当前公开语言。
 * @returns 关联资源的发布结果。
 */
export const getRelatedContent = cache(function getRelatedContent(id: string, locale: string) {
  return getGoData<PublishedContent>(`/api/v1/public/content/id/${encodeURIComponent(id)}?${new URLSearchParams({ locale })}`);
});

/**
 * 读取已发布的分页列表。
 * @param kind 业务类型。
 * @param locale 目标语言。
 * @param page 页码。
 * @param categoryId 可选的分类 ID。
 * @param pageSize 每页最大项目数。
 * @returns 公开内容分页。
 */
export function getPublicList(kind: ContentKind, locale: string, page: number, categoryId?: string, pageSize = 12) {
  const query = new URLSearchParams({ locale, page: String(page), pageSize: String(pageSize) });
  if (categoryId) query.set("categoryId", categoryId);
  return getGoData<Page<PublishedContent>>(`/api/v1/public/content/${kind}?${query}`);
}

/**
 * 读取指定内容在目标语言里的已保存草稿与当前发布快照。
 * @param id 稳定内容 ID。
 * @param locale 要预览的语言。
 * @param cookie 经过过滤的 Go 会话 cookie。
 * @returns 当前草稿与可用的生效发布版本。
 */
export function getDraft(id: string, locale: string, cookie: string) {
  return getGoData<Draft>(`/api/v1/admin/content/${encodeURIComponent(id)}/drafts/${encodeURIComponent(locale)}`, cookie);
}

/**
 * 构造网站、预览均可用的受限媒体路径。
 * @param id 已发布或草稿中的资源 ID。
 * @param preview 是否使用经过会话检查的预览读取路径。
 * @returns 同源图片 URL，缺失 ID 时返回 undefined。
 */
export function mediaPath(id?: string, preview = false) {
  if (!id || !/^[a-z\d][a-z\d_-]{0,63}$/i.test(id)) return undefined;
  return `${preview ? "/preview/media" : "/media"}/${encodeURIComponent(id)}`;
}

/**
 * 只将经过格式校验的官方会话凭据转交给 Go。
 * @param value 收到的会话 cookie 值。
 * @returns Cookie 头部值，格式错误或未登录时返回 undefined。
 */
export function sessionHeader(value?: string) {
  return value && /^[a-zA-Z0-9_.~-]{16,512}$/.test(value) ? `${sessionCookieName}=${value}` : undefined;
}
