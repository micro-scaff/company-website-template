
/**
 * 展示当前语言下已发布的公共联系方式、栏目和版权。
 */
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/navigation";
import { navigation } from "@/config/navigation";
import type { SiteData } from "@/lib/go-api";
import { isSectionKey, resolveSiteHref } from "@/lib/site-paths";
import { ContactDetails } from "./contact-details";

import { TextLink } from "./shared.styles";
import {
  Footer,
  FooterBottom,
  FooterContact,
  FooterInner,
  FooterNav,
  FooterTitle,
} from "./site-footer.styles";

/**
 * 生成当前发布状态下的页脚。
 * @param props 公开站点配置和已知语言，独立骨架模式下可省略。
 * @returns 网站页脚。
 */
export async function SiteFooter({ site, locales }: { site?: SiteData; locales?: readonly string[] }) {
  const t = await getTranslations("Common");
  const page = await getTranslations("Pages");
  const sections = await getTranslations("Sections");
  const items = site?.navigation?.filter(({ enabled, key }) => enabled && isSectionKey(key))
    .map(({ key, label, ...item }) => ({ key, label: label || (isSectionKey(key) ? page(key) : key), ...item }))
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    ?? navigation.map(({ href, label }) => ({ key: label, href, label: page(label), target: undefined }));
  const fields = site?.brand?.fields;

  return (
    <Footer>
      <FooterInner>
        <FooterContact>
          <FooterTitle>{site ? page("contact") : t("contacts")}</FooterTitle>
          {site ? <ContactDetails fields={fields} contacts={site.brand?.contacts} locale={site.locale} locales={locales}
            copy={{ address: sections("address"), qr: sections("qr") }} />
            : <TextLink href="/contact" aria-label={t("linkTo", { target: page("contact") })}>link</TextLink>}
        </FooterContact>

        <FooterNav aria-label={t("footerNav")}>
          {items.map(({ key, href, label, target }) => {
            const link = resolveSiteHref(href, locales);
            if (!link) return null;
            return <Link key={key} href={link.href} target={target === "_blank" ? "_blank" : undefined}
              rel={target === "_blank" ? "noopener noreferrer" : undefined}>{label}</Link>;
          })}
        </FooterNav>
      </FooterInner>

      {site ? (fields?.copyright || fields?.filing) && <FooterBottom>{[fields.copyright, fields.filing].filter(Boolean).join(" · ")}</FooterBottom>
        : <FooterBottom>{t("copyright")}</FooterBottom>}
    </Footer>
  );
}
