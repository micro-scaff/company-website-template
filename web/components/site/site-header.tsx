/**
 * 展示已发布的品牌、导航、语言选择和咨询入口。
 */
import { getTranslations } from "next-intl/server";
import { navigation } from "@/config/navigation";
import { mediaPath, type SiteData, type SiteLanguage } from "@/lib/go-api";
import { getAvailableSections, isSectionKey } from "@/lib/site-paths";
import { LanguageSwitcher } from "./language-switcher";
import { Navigation } from "./navigation";
import { TextLink } from "./shared.styles";
import { DesktopNav, Header, HeaderInner, LogoLink, MobileMenu } from "./site-header.styles";
import { SiteMedia } from "./site-media";

/**
 * 生成当前公开语言的头部和移动菜单。
 * @param props 公开站点配置及可选语言。
 * @returns 网站头部。
 */
export async function SiteHeader({ site, languages }: { site?: SiteData; languages?: SiteLanguage[] }) {
  const t = await getTranslations("Common");
  const page = await getTranslations("Pages");
  const items = site?.navigation?.filter(({ enabled, key }) => enabled && isSectionKey(key))
    .map(({ key, label, ...item }) => ({ key, label: label || (isSectionKey(key) ? page(key) : key), ...item }))
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    ?? navigation.map(({ label, href }) => ({ label: page(label), href }));
  const name = site?.brand?.title || site?.brand?.fields?.companyName || t("brand");
  const logo = mediaPath(site?.brand?.fields?.logoId);
  const locales = languages?.map(({ code }) => code);
  const hasContact = site && getAvailableSections(site).includes("contact");

  return (
    <Header>
      <HeaderInner>
        <LogoLink href="/" aria-label={t("backHome")}>
          {logo ? <SiteMedia src={logo} alt="" className="website-logo" /> : <span aria-hidden="true">{site ? [...name][0] : "C"}</span>}{name}
        </LogoLink>
        <DesktopNav aria-label={t("mainNav")}>
          <Navigation items={items} locales={locales} />
        </DesktopNav>
        {hasContact && <TextLink className="website-consultation-link" href="/contact#consultation">{(await getTranslations("Sections"))("consultation")}</TextLink>}
        <LanguageSwitcher label={t("language")} languages={languages} />
        <MobileMenu>
          <summary>{t("menu")}</summary>
          <nav aria-label={t("mobileNav")}><Navigation items={items} locales={locales} mobile /></nav>
        </MobileMenu>
      </HeaderInner>
    </Header>
  );
}
