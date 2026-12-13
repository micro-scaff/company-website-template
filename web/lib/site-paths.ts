/**
 * 定义官网栏目、稳定详情地址和可渲染的站内外链接。
 */
import { navigation } from "../config/navigation";
import { routing } from "../i18n/routing";
import type { SiteData } from "./go-api";
import { stripSiteLocale } from "./navigation";

export type SectionKey = (typeof navigation)[number]["label"];
export const sectionKinds = { services: "service", products: "product", news: "article", careers: "job" } as const;
export type DetailSection = keyof typeof sectionKinds;
export type ContentKind = (typeof sectionKinds)[DetailSection] | "page" | "category" | "site_config" | "ui_dictionary";

/**
 * 获取指定栏目在语言前缀之后的路由。
 * @param section 官网栏目键。
 * @returns 以斜杠开始的路径。
 */
export function sectionPath(section: SectionKey) {
  return navigation.find(({ label }) => label === section)!.href;
}

/**
 * 判断一个路径片段是否为内置官网栏目。
 * @param value 待判断的片段。
 * @returns 是否匹配非首页栏目。
 */
export function isSectionSegment(value: string) {
  return navigation.some(({ href }) => href === `/${value}`);
}

/**
 * 判断一个候选键是否属于预设栏目。
 * @param value 待判断的栏目键。
 * @returns 是否可用于栏目和翻译查找。
 */
export function isSectionKey(value: string): value is SectionKey {
  return navigation.some(({ label }) => label === value);
}

/**
 * 读取当前语言可访问的站内栏目，兼容尚未发布可用栏目字段的 Go 版本。
 * @param site 当前语言下的公开站点数据。
 * @returns 公开的站内栏目键。
 */
export function getAvailableSections(site: Pick<SiteData, "availableSections" | "navigation">): SectionKey[] {
  const keys = site.availableSections ?? site.navigation?.filter(({ enabled }) => enabled).map(({ key }) => key) ?? [];
  return keys.filter(isSectionKey);
}

/**
 * 判断一个路径片段是否可用作稳定资源标识。
 * @param value 路由参数或数据中的资源标识。
 * @returns 标识是否仅含受支持的字符和长度。
 */
export function isResourceId(value: string) {
  return /^[a-z\d][a-z\d_-]{0,63}$/i.test(value);
}

/**
 * 为没有语言前缀的站内路径添加目标语言。
 * @param locale 目标语言代码。
 * @param pathname 不含语言前缀的路径。
 * @returns 官网公开路径。
 */
export function localizedPath(locale: string, pathname: string) {
  return `/${encodeURIComponent(locale)}${pathname === "/" ? "" : pathname}`;
}

/**
 * 规范化运营配置的链接，限定站内路径或没有凭据的 HTTP(S) 地址。
 * @param href 配置中的原始链接。
 * @param knownLocales 站点已知语言标识，用于识别带语言的复制地址。
 * @returns 可渲染的链接及其站内外类型，非法地址返回 undefined。
 */
export function resolveSiteHref(href?: string, knownLocales: readonly string[] = []) {
  if (!href || /[\\\u0000-\u001f\u007f]/.test(href)) return undefined;
  if (href.startsWith("#") && href.length > 1) return { href, external: false };
  if (href.startsWith("/") && !href.startsWith("//")) {
    const locales: string[] = [...routing.locales, ...knownLocales];
    const [first, section] = href.split(/[?#]/, 1)[0].slice(1).split("/");
    const reserved = ["api", "admin", "media", "preview", "_next", "_vercel"];
    if (first && section && isSectionSegment(section) && !isSectionSegment(first)
      && !reserved.includes(first.toLowerCase()) && isLocaleCode(first)) locales.push(first);
    const normalized = stripSiteLocale(href, locales);
    return normalized.startsWith("//") ? undefined : { href: normalized, external: false };
  }
  if (!/^https?:\/\//i.test(href)) return undefined;
  const url = URL.parse(href);
  if (!url || url.username || url.password) return undefined;
  return { href: url.href, external: true };
}

/**
 * 识别运营复制链接时可能使用的旧语言前缀。
 * @param segment 路径首段。
 * @returns 浏览器能否将首段解释为有效语言码。
 */
function isLocaleCode(segment: string) {
  try {
    return Boolean(new Intl.Locale(segment));
  } catch {
    return false;
  }
}

/**
 * 解析列表查询中的正整数页码。
 * @param value 查询参数的候选值。
 * @returns 1 至 10000 的页码，其他输入使用首页。
 */
export function parsePageNumber(value?: string | string[]) {
  if (typeof value !== "string" || !/^\d{1,5}$/.test(value)) return 1;
  const page = Number(value);
  return page > 0 && page <= 10000 ? page : 1;
}
