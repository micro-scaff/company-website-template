/**
 * 组合共享的头部、页脚和无障碍页面跳过链接。
 */
import { getTranslations } from "next-intl/server";
import type { SiteData, SiteLanguage } from "@/lib/go-api";
import { SiteHeader } from "./site-header";
import { SiteFooter } from "./site-footer";
import { Main, Shell, SkipLink } from "./site-shell.styles";

/**
 * 组装网站外壳，并将发布数据传给展示组件。
 * @param props 栏目内容、品牌配置和当前公开语言。
 * @returns 网站外壳。
 */
export async function SiteShell({ children, site, languages }: {
  children: React.ReactNode;
  site?: SiteData;
  languages?: SiteLanguage[];
}) {
  const t = await getTranslations("Common");

  return (
    <Shell>
      <SkipLink href="#main-content">{t("skip")}</SkipLink>
      <SiteHeader site={site} languages={languages} />
      <Main id="main-content" tabIndex={-1}>
        {children}
      </Main>
      <SiteFooter site={site} locales={languages?.map(({ code }) => code)} />
    </Shell>
  );
}
