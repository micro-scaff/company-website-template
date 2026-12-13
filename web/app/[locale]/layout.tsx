/**
 * 为当前公开语言生成站点根布局、方向和共享元信息。
 */
import type { Metadata } from "next";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteShell } from "@/components/site/site-shell";
import { StyledComponentsRegistry } from "@/components/providers/styled-components-registry";
import { routing } from "@/i18n/routing";
import { GoApiError, getApiOrigin, getPublicLanguages, getPublicSite, mediaPath } from "@/lib/go-api";
import "../globals.css";
import "../business.css";

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

// 已发布状态和语言配置会在运行中变化，栏目及详情均按请求渲染。
export const dynamic = "force-dynamic";

/**
 * 组合当前语言的品牌名称、站点说明和网站图标。
 * @param props 包含当前语言参数的布局参数。
 * @returns 官网共享元信息。
 */
export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  const site = await readSite(locale);
  const t = await getTranslations({ locale, namespace: "Common" });
  const name = site?.brand?.title || site?.brand?.fields?.companyName || t("brand");
  const favicon = mediaPath(site?.brand?.fields?.faviconId);
  return {
    title: { default: name, template: `%s | ${name}` },
    description: site?.brand?.summary || t("description"),
    ...(favicon ? { icons: { icon: favicon } } : {}),
  };
}

/**
 * 校验目标语言并读取公开站点配置。
 * @param locale 当前语言参数。
 * @returns 业务模式的站点配置或骨架模式的 undefined。
 */
async function readSite(locale: string) {
  if (!getApiOrigin()) {
    if (!hasLocale(routing.locales, locale)) notFound();
    return undefined;
  }
  try {
    return await getPublicSite(locale);
  } catch (error) {
    if (error instanceof GoApiError && error.status === 404) notFound();
    throw error;
  }
}

/**
 * 输出符合当前配置的文档语言和书写方向。
 * @param props 语言参数和栏目内容。
 * @returns 官网根布局。
 */
export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  const site = await readSite(locale);
  const languages = site ? (await getPublicLanguages()).languages : undefined;
  const direction = languages?.find(({ code }) => code === locale)?.direction === "rtl" ? "rtl" : "ltr";
  const configuredAccent = site?.brand?.fields?.primaryColor;
  const accent = configuredAccent && /^#[a-f\d]{6}$/i.test(configuredAccent)
    ? {
      "--accent": configuredAccent,
      "--accent-strong": "color-mix(in srgb, var(--accent) 40%, black)",
      "--accent-soft": "color-mix(in srgb, var(--accent) 12%, white)",
    } as React.CSSProperties : undefined;

  return (
    <html lang={locale} dir={direction}>
      <body style={accent}>
        <StyledComponentsRegistry>
          <NextIntlClientProvider locale={locale} messages={null}>
            <SiteShell site={site} languages={languages}>{children}</SiteShell>
          </NextIntlClientProvider>
        </StyledComponentsRegistry>
      </body>
    </html>
  );
}
