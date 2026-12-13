/**
 * 生成官网栏目的本地化标题、描述和规范地址，并标记详情占位页。
 */
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { navigation } from "@/config/navigation";
import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import type messages from "@/messages/zh-CN.json";

/**
 * 读取构建时配置的官网公开来源。
 * @returns {string | undefined} 规范化的 HTTP 或 HTTPS 来源，未配置时返回 undefined。
 * @throws {Error} 来源包含路径、用户信息、查询、片段或不是有效的 HTTP(S) URL。
 */
export function getSiteOrigin(): string | undefined {
  const value = process.env.SITE_ORIGIN?.trim();
  if (!value) return undefined;

  if (!/^https?:\/\/[^/@?#\\\s]+\/?$/i.test(value) || !URL.canParse(value)) {
    throw new Error("SITE_ORIGIN 必须是仅含协议、主机与可选端口的 HTTP 或 HTTPS 地址。");
  }

  return new URL(value).origin;
}

/**
 * 生成当前语言的页面元信息，标题模板由语言根布局统一拼接。
 * @param {keyof typeof messages.Pages} key 页面词典键，与公开栏目导航对应。
 * @returns {Promise<Metadata>} 栏目页的 SEO 元信息，详情占位页仅提供标题并禁止索引。
 */
export async function createPageMetadata(key: keyof typeof messages.Pages): Promise<Metadata> {
  const titles = await getTranslations("Pages");
  const title = titles(key);
  const publicPage = navigation.find(({ label }) => label === key);
  if (!publicPage) return { title, robots: { index: false } };

  const descriptions = await getTranslations("Descriptions");
  const description = descriptions(publicPage.label);
  const origin = getSiteOrigin();
  if (!origin) return { title, description };

  const locale = await getLocale();
  // Next.js 会将 URL 实例按当前页面路径解析，绝对地址字符串可保留目标语言路径。
  const languages = Object.fromEntries(routing.locales.map((language) => [
    language,
    new URL(getPathname({ locale: language, href: publicPage.href }), origin).href,
  ]));

  return { title, description, alternates: { canonical: languages[locale], languages } };
}
