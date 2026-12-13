/**
 * 统一官网栏目、SEO 和正文的公开性校验。
 */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { GoApiError, getPublicContent, getPublicSite, mediaPath } from "./go-api";
import { getSiteOrigin } from "./metadata";
import { getAvailableSections, isResourceId, localizedPath, sectionKinds, sectionPath, type DetailSection, type SectionKey } from "./site-paths";

export type LocalePageProps = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
export type DetailPageProps = { params: Promise<{ locale: string; id: string }> };

/**
 * 判断一个栏目是否属于有稳定详情页的列表栏目。
 * @param section 官网栏目键。
 * @returns 栏目是否提供业务列表。
 */
export function isListSection(section: SectionKey): section is DetailSection {
  return Object.hasOwn(sectionKinds, section);
}

/**
 * 读取当前语言公开的栏目或详情，无可用发布版本时返回空值。
 * @param section 官网栏目键。
 * @param locale 访问语言。
 * @param id 对应详情的稳定 ID，没有时为栏目入口。
 * @returns 公开站点配置和所需的已发布正文。
 */
async function readBusinessEntry(section: SectionKey, locale: string, id?: string) {
  try {
    const site = await getPublicSite(locale);
    const menu = site.navigation?.find(({ key, enabled }) => key === section && enabled);
    if (id) {
      if (!isListSection(section) || !isResourceId(id)) return undefined;
      return { site, menu, content: await getPublicContent(sectionKinds[section], id, locale) };
    }
    if (section !== "home" && !getAvailableSections(site).includes(section)) return undefined;
    if (!isListSection(section) || section === "careers") {
      return { site, menu, content: await getPublicContent("page", section, locale) };
    }
    return { site, menu, content: undefined };
  } catch (error) {
    if (error instanceof GoApiError && error.status === 404) return undefined;
    throw error;
  }
}

/**
 * 确认栏目与目标译文公开可见，由页面渲染处理实际的 404。
 * @param section 官网栏目键。
 * @param locale 访问语言。
 * @param id 对应详情的稳定 ID，没有时为栏目入口。
 * @returns 公开站点配置和所需的已发布正文。
 */
export async function resolveBusinessEntry(section: SectionKey, locale: string, id?: string) {
  const entry = await readBusinessEntry(section, locale, id);
  if (!entry) notFound();
  return entry;
}

/**
 * 由同一份公开快照生成搜索引擎元信息。
 * @param section 官网栏目键。
 * @param locale 当前语言。
 * @param id 对应详情的稳定 ID。
 * @returns 已发布标题、说明、规范地址及准确的语言替代地址。
 */
export async function createBusinessMetadata(section: SectionKey, locale: string, id?: string): Promise<Metadata> {
  const entry = await readBusinessEntry(section, locale, id);
  if (!entry) return { robots: { index: false } };
  const { site, menu, content } = entry;
  const t = await getTranslations({ locale, namespace: "Pages" });
  const payload = content?.payload;
  const title = payload?.seoTitle || payload?.title || menu?.label || t(section);
  const description = payload?.seoDescription || payload?.summary || site.dictionary?.Descriptions?.[section]
    || site.brand?.summary || site.dictionary?.Common?.description;
  const origin = getSiteOrigin();
  if (!origin) return { title, description };

  const path = `${sectionPath(section)}${id ? `/${encodeURIComponent(content?.id ?? id)}` : ""}`;
  const active = content?.availableLocales ?? site.availableLocales ?? [locale];
  const languages = Object.fromEntries(active.map((language) => [language, new URL(localizedPath(language, path), origin).href]));
  const image = mediaPath(payload?.coverId);
  return {
    title, description,
    alternates: { canonical: new URL(localizedPath(locale, path), origin).href, languages },
    openGraph: { title, description, ...(image ? { images: [new URL(image, origin).href] } : {}) },
  };
}
