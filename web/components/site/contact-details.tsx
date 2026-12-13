/**
 * 在联系页、页脚及品牌预览中展示有序联系人与原有联系方式。
 */
import { mediaPath, type SiteContact } from "@/lib/go-api";
import { localizedPath, resolveSiteHref } from "@/lib/site-paths";
import { SiteMedia } from "./site-media";

/**
 * 为电话和邮箱生成可点击地址，格式不受支持时保留原文。
 * @param kind 联系方式类型。
 * @param value 运营填写的联系方式。
 * @returns 用于渲染的联系方式。
 */
function contactLink(kind: string, value: string) {
  const phone = value.replace(/[^+\d]/g, "");
  const link = kind.startsWith("phone") && /^\+?\d{6,20}$/.test(phone) ? `tel:${phone}`
    : kind.startsWith("email") && /^[^@\s?]+@[^@\s?]+\.[^@\s?]+$/.test(value) ? `mailto:${value}` : undefined;
  return link ? <a href={link}>{value}</a> : value;
}

/**
 * 按配置顺序显示联系方式，并为迁移前发布的品牌保留原有字段。
 * @param props 当前语言及文案、有序的联系方式、原有字段和媒体访问上下文。
 * @returns 可辨识的联系区，未填写可展示信息时返回 null。
 */
export function ContactDetails({ fields, contacts, locale, locales, copy, className, showQr = false, preview = false }: {
  fields?: Record<string, string>;
  contacts?: SiteContact[];
  locale: string;
  locales?: readonly string[];
  copy: { address: string; qr: string };
  className?: string;
  showQr?: boolean;
  preview?: boolean;
}) {
  const legacy = Object.entries(fields ?? {}).filter(([key, value]) => /^(phone|email|address)(?:[2-9]|\d{2})?$/.test(key) && value);
  const extra = fields?.contacts?.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) ?? [];
  const wechat = fields?.wechatId;
  const wechatMedia = wechat && /^[A-Z2-7]{26}$/.test(wechat) ? wechat : undefined;
  const legacyQr = showQr ? mediaPath(fields?.contactQrId || fields?.qrId || wechatMedia, preview) : undefined;
  if (wechat && !wechatMedia) extra.push(wechat);

  const entries = (contacts ?? []).flatMap(({ name, region, phone, email, address, mapUrl, qrId }, index) => {
    const map = resolveSiteHref(mapUrl, locales ?? [locale]);
    const href = map && (map.external || map.href.startsWith("#") ? map.href : localizedPath(locale, map.href));
    const qr = showQr ? mediaPath(qrId, preview) : undefined;
    if (!(name || region || phone || email || address || href || qr)) return [];

    return [<div key={index} className="website-contact-entry">
      {name && <strong>{name}</strong>}
      {region && <div>{region}</div>}
      {phone && <div>{contactLink("phone", phone)}</div>}
      {email && <div>{contactLink("email", email)}</div>}
      {href ? <div><a href={href}>{address || copy.address}</a></div> : address && <div>{address}</div>}
      {qr && <SiteMedia src={qr} alt={name ? `${name} · ${copy.qr}` : copy.qr} className="website-qr" />}
    </div>];
  });
  const hasLegacy = legacy.length > 0 || extra.length > 0 || Boolean(legacyQr);
  if (!entries.length && !hasLegacy) return null;

  return <address className={["website-contacts", className].filter(Boolean).join(" ")}>
    {entries}
    {hasLegacy && <div className="website-contact-entry">
      {legacy.map(([key, value]) => <div key={key}>{contactLink(key, value)}</div>)}
      {extra.map((line, index) => <div key={index}>{line}</div>)}
      {legacyQr && <SiteMedia src={legacyQr} alt={copy.qr} className="website-qr" />}
    </div>}
  </address>;
}
