/**
 * 显示已识别语言下的下架、缺译或未知路由提示。
 */
import { headers } from "next/headers";
import { getLocale, getTranslations } from "next-intl/server";
import { PageTitle, TextLink } from "@/components/site/shared.styles";
import { getApiOrigin, getPublicSite, GoApiError } from "@/lib/go-api";
import { getAvailableSections, isSectionKey, sectionPath } from "@/lib/site-paths";
import { NotFoundContent } from "../not-found.styles";

/**
 * 在当前语言内提供可用的栏目或首页返回入口。
 * @returns 当前语言的 404 内容。
 */
export default async function NotFound() {
  const t = await getTranslations("Common");
  const business = await getTranslations("Business");
  const section = getApiOrigin() ? (await headers()).get("x-website-section") : null;
  const sectionHref = section && isSectionKey(section) ? await resolveSectionHref(section) : undefined;
  return (
    <NotFoundContent>
      <PageTitle>{t("notFound")}</PageTitle>
      <TextLink href="/">{t("backHome")}</TextLink>
      {sectionHref && <TextLink href={sectionHref}>{business("backToSection")}</TextLink>}
    </NotFoundContent>
  );
}

/**
 * 只在缺译或下架详情所属栏目仍可访问时提供返回链接。
 * @param section 详情所属的内置栏目。
 * @returns 栏目地址，不可访问时返回 undefined。
 */
async function resolveSectionHref(section: Parameters<typeof sectionPath>[0]) {
  try {
    const site = await getPublicSite(await getLocale());
    return getAvailableSections(site).includes(section) ? sectionPath(section) : undefined;
  } catch (error) {
    if (error instanceof GoApiError && error.status === 404) return undefined;
    throw error;
  }
}
