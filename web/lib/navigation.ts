/**
 * 处理导航路径、栏目高亮与语言前缀。
 */

/**
 * 去掉已知语言前缀，保留原始查询参数和片段，供当前语言的链接组件使用。
 * @param href 已校验的站内地址。
 * @param locales 已知语言标识。
 * @returns 不含已知语言前缀的站内地址。
 */
export function stripSiteLocale(href: string, locales: readonly string[]): string {
  const matched = /^\/([^/?#]+)(\/[^?#]*)?(.*)$/.exec(href);
  if (!matched || !locales.some((locale) => locale.toLowerCase() === matched[1].toLowerCase())) return href;
  return `${matched[2] || "/"}${matched[3]}`;
}

/**
 * 判断导航链接是否指向当前页面或栏目。
 * @param pathname 不含语言前缀的当前路径。
 * @param href 不含语言前缀和查询参数的栏目路径。
 * @returns 当前页面、栏目或无高亮状态。
 */
export function getNavigationCurrent(pathname: string, href: string): "page" | "location" | undefined {
  if (pathname === href) return "page";
  if (href !== "/" && pathname.startsWith(`${href}/`)) return "location";
  return undefined;
}

/**
 * 保留语言切换时的原始查询参数和片段。
 * @param pathname 已含目标语言前缀的目标路径。
 * @param search 浏览器地址中的原始查询字符串。
 * @param hash 浏览器地址中的原始片段。
 * @returns 完整的语言切换地址。
 */
export function getLocaleSwitchHref(pathname: string, search: string, hash: string): string {
  return `${pathname}${search}${hash}`;
}
