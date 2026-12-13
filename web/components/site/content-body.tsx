/**
 * 展示已发布内容或已认证草稿的正文、图片、业务字段和配置模块。
 */
import { Fragment } from "react";
import type { ContentKind, SectionKey } from "@/lib/site-paths";
import { isResourceId, isSectionKey, isSectionSegment, resolveSiteHref, sectionKinds, sectionPath, type DetailSection } from "@/lib/site-paths";
import { GoApiError, getPublicLanguages, getRelatedContent, mediaPath, type ContentModule, type ContentPayload, type PublishedContent } from "@/lib/go-api";
import { Link } from "@/i18n/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BannerDeck } from "./banner-deck";
import { SiteMedia } from "./site-media";
import { TextLink } from "./shared.styles";
import { inlineText, textBlocks } from "@/lib/rich-text";

/**
 * 按产品发布配置组合参考价格，尊重隐藏、面议和空值。
 * @param fields 当前产品字段。
 * @param inquiry 当前语言的面议文案。
 * @returns 可展示的价格文本或空字符串。
 */
export function displayPrice(fields: Record<string, string> | undefined, inquiry: string) {
  if (!fields || fields.showPrice === "false" || fields.priceVisible === "false" || fields.priceMode === "hidden") return "";
  if (fields.priceMode === "inquiry") return inquiry;
  if (!fields.price) return "";
  return [fields.price, fields.currency, fields.priceUnit].filter(Boolean).join(" ");
}

/**
 * 将正文渲染为受限的标题、段落、列表和图片，并由 React 作文本转义。
 * @param props 正文、可用栏目、已知语言、媒体和预览状态。
 * @returns 安全格式化的正文，没有正文时返回 null。
 */
export function BodyText({ text, activeSections, locales, images = false, preview = false, home = false }: {
  text?: string; activeSections?: readonly SectionKey[]; locales?: readonly string[]; images?: boolean; preview?: boolean; home?: boolean;
}) {
  if (!text?.trim()) return null;
  return <div className="website-prose">{textBlocks(text, images).map((block, index) => {
    if (block.kind === "image") {
      const src = mediaPath(block.assetId, preview);
      return src && <figure key={index} className="website-prose-image"><SiteMedia src={src} alt={block.alt} /></figure>;
    }
    if (block.kind === "list") return <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{renderInline(item, { activeSections, locales, preview, home })}</li>)}</ul>;
    const inline = renderInline(block.text, { activeSections, locales, preview, home });
    if (block.kind === "heading2") return <h2 key={index}>{inline}</h2>;
    if (block.kind === "heading3") return <h3 key={index}>{inline}</h3>;
    return <p key={index}>{inline}</p>;
  })}</div>;
}

/**
 * 将文本标记变成 React 元素，未经允许的地址只显示原文。
 * @param value 放在正文块内的字符串。
 * @param options 可访问栏目、已知语言和页面状态。草稿预览中的链接只显示文字。
 * @returns 经过 React 转义的行内元素。
 */
function renderInline(value: string, { activeSections, locales, preview, home }: {
  activeSections?: readonly SectionKey[]; locales?: readonly string[]; preview: boolean; home: boolean;
}) {
  return inlineText(value).map((node, index) => {
    if (node.kind === "strong") return <strong key={index}>{node.text}</strong>;
    if (node.kind === "link") {
      const link = preview ? undefined : attachHomepageSource(enabledLink(node.href, activeSections, locales), home);
      return link ? <Link key={index} href={link}>{node.text}</Link> : node.text;
    }
    return node.text;
  });
}

/**
 * 在渲染前排除未启用栏目的配置链接。
 * @param href 已配置的站内或站外目标。
 * @param activeSections 当前语言还可访问的栏目，预览时可省略。
 * @param locales 已知语言标识。
 * @returns 可渲染的链接地址。
 */
function enabledLink(href: string | undefined, activeSections?: readonly SectionKey[], locales?: readonly string[]) {
  const link = resolveSiteHref(href, locales);
  if (!link || !activeSections || link.external || link.href.startsWith("#")) return link?.href;
  const first = link.href.split(/[/?#]/)[1];
  return isSectionKey(first) && isSectionSegment(first) && !activeSections.includes(first) ? undefined : link.href;
}

/**
 * 从公开快照中批量解析每个模块关联 ID，排除缺译与已关闭内容。
 * @param modules 即将渲染的模块。
 * @param locale 当前语言。
 * @returns 以稳定 ID 索引的可访问内容。
 */
async function moduleRelations(modules: ContentModule[], locale: string) {
  const ids = [...new Set(modules.flatMap(({ items }) => items?.flatMap(({ contentId }) => contentId && isResourceId(contentId) ? [contentId] : []) ?? []))];
  const results = new Map<string, PublishedContent>();
  for (let offset = 0; offset < ids.length; offset += 12) {
    await Promise.all(ids.slice(offset, offset + 12).map(async (id) => {
      try {
        results.set(id, await getRelatedContent(id, locale));
      } catch (error) {
        if (!(error instanceof GoApiError) || error.status !== 404) throw error;
      }
    }));
  }
  return results;
}

/**
 * 根据关联快照构造仍然启用的栏目或详情入口。
 * @param content 已验证为公开的关联内容。
 * @param activeSections 允许访问的预设栏目键。
 * @returns 默认关联链接，固定页不可访问或不支持该类型时返回 undefined。
 */
function relatedHref(content: PublishedContent, activeSections: readonly string[]) {
  if (content.kind === "page") {
    return isSectionKey(content.key) && activeSections.includes(content.key) ? sectionPath(content.key) : undefined;
  }
  const match = (Object.keys(sectionKinds) as DetailSection[]).find((section) => sectionKinds[section] === content.kind);
  return match ? `${sectionPath(match)}/${encodeURIComponent(content.id)}` : undefined;
}

/**
 * 渲染发布顺序中的首页或正文模块及其可访问的关联内容。
 * @param props 模块、已公开栏目、关联条目及预览状态。
 * @returns 响应式模块集合，空配置时返回 null。
 */
export async function ContentModules({ modules, activeSections, preview = false, home = false, translationLocale }: {
  modules?: ContentModule[];
  activeSections: readonly SectionKey[];
  preview?: boolean;
  home?: boolean;
  translationLocale?: string;
}) {
  const rendered = (modules ?? []).filter(({ enabled }) => enabled !== false).toSorted((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  if (!rendered.length) return null;
  const t = translationLocale ? await getTranslations({ locale: translationLocale, namespace: "Business" }) : await getTranslations("Business");
  const linked = preview ? new Map<string, PublishedContent>() : await moduleRelations(rendered, await getLocale());
  const locales = preview ? undefined : (await getPublicLanguages()).languages.map(({ code }) => code);
  const blocks = rendered.map((module) => ({ ...module, link: preview ? undefined : attachHomepageSource(enabledLink(module.href, activeSections, locales), home) }));
  const banners = blocks.filter(({ type }) => type === "banner");
  return <>
    {blocks.map((module) => {
      if (module.type === "banner" && module === banners[0]) {
        return <BannerDeck key={module.id} previous={t("previous")} next={t("next")} items={banners.map((banner) => ({
          id: banner.id, title: banner.title, body: banner.body, linkLabel: banner.linkLabel, href: banner.link,
          src: mediaPath(banner.assetId, preview), mobileSrc: mediaPath(banner.mobileAssetId, preview),
        }))} />;
      }
      if (module.type === "banner") return null;
      const asset = mediaPath(module.assetId, preview);
      return <section key={module.id} className="website-panel">
        {module.title && <h2>{module.title}</h2>}
        <BodyText text={module.body} activeSections={activeSections} locales={locales} preview={preview} home={home} />
        {asset && <SiteMedia src={asset} alt={module.title || ""} className="website-module-image" />}
        {!!module.items?.length && <ul className="website-module-items">{module.items.map((item, index) => {
          const content = item.contentId ? linked.get(item.contentId) : undefined;
          if (!content && item.contentId && !preview) return null;
          const configuredImage = mediaPath(item.assetId, preview);
          const image = configuredImage ?? mediaPath(content?.payload.coverId, preview);
          const title = item.title || (content ? content.payload.title : undefined);
          const alt = (configuredImage ? title : content?.payload.coverAlt || title) || "";
          const target = preview ? undefined : attachHomepageSource(
            enabledLink(item.href, activeSections, locales) ?? (content ? relatedHref(content, activeSections) : undefined), home);
          return <li key={index}>
            {image && <SiteMedia src={image} alt={alt} className="website-module-image" />}
            {title && <h3>{target ? <Link href={target}>{title}</Link> : title}</h3>}
            <BodyText text={item.body || content?.payload.summary} activeSections={activeSections} locales={locales} preview={preview} home={home} />
          </li>;
        })}</ul>}
        {module.link && module.linkLabel && <TextLink href={module.link}>{module.linkLabel}</TextLink>}
      </section>;
    })}
  </>;
}

/**
 * 标记首页进入咨询表单的链接，不修改其他站内外 URL。
 * @param link 已通过校验的链接。
 * @param home 链接是否来自首页模块。
 * @returns 可选的带公开来源标记的 URL。
 */
function attachHomepageSource(link: string | undefined, home: boolean) {
  if (!home || !link) return link;
  const matched = /^\/contact(?:\?([^#]*))?(#.*)?$/.exec(link);
  if (!matched) return link;
  const query = new URLSearchParams(matched[1]);
  query.set("source", "home");
  return `/contact?${query}${matched[2] ?? ""}`;
}

/**
 * 渲染文章、产品、岗位或固定页面共用的已填字段和正文。
 * @param props 内容版本、正文、公开栏目和预览状态。
 * @returns 正文及可用的业务数据。
 */
export async function ContentBody({ payload, kind, activeSections = [], preview = false, home = false, translationLocale }: {
  payload: ContentPayload;
  kind: ContentKind;
  activeSections?: readonly SectionKey[];
  preview?: boolean;
  home?: boolean;
  translationLocale?: string;
}) {
  const t = translationLocale ? await getTranslations({ locale: translationLocale, namespace: "Sections" }) : await getTranslations("Sections");
  const business = translationLocale ? await getTranslations({ locale: translationLocale, namespace: "Business" }) : await getTranslations("Business");
  const locales = preview ? undefined : (await getPublicLanguages()).languages.map(({ code }) => code);
  const fields = payload.fields ?? {};
  const image = mediaPath(payload.coverId, preview);
  const price = displayPrice(fields, business("priceInquiry"));
  const audience = fields.audience || fields.targetAudience || fields.customers;
  const scope = fields.scope || fields.serviceScope || fields.serviceContent;
  const process = fields.process || fields.processSteps;
  const standards = fields.standards || fields.serviceStandard;
  const values = kind === "product" ? [[t("price"), price], [t("sla"), fields.showSla === "false" || fields.slaVisible === "false" ? "" : fields.sla], [t("scope"), scope], [t("customers"), audience], [t("process"), process], [business("deliverables"), fields.deliverables], [business("message"), fields.notes]]
    : kind === "service" ? [[t("positioning"), fields.positioning], [t("serviceContent"), scope], [t("standards"), standards], [t("customers"), audience], [t("value"), fields.value], [t("process"), process], [t("partnershipModel"), fields.cooperation]]
      : kind === "job" ? [[t("jobInfo"), [fields.location, fields.department, fields.employmentType, fields.salary].filter(Boolean).join(" · ")], [t("responsibilities"), fields.responsibilities], [t("requirements"), fields.requirements], [t("applicationMethod"), fields.applyInstructions || fields.submissionInstructions], [business("message"), fields.notes]]
        : [[t("mission"), [fields.mission, fields.vision].filter(Boolean).join("\n")], [t("strengths"), fields.strengths], [t("culture"), fields.culture], [t("advantages"), fields.advantages], [t("partnershipModel"), fields.cooperation], [t("applicationMethod"), fields.applyInstructions || fields.submissionInstructions]];
  const populated = values.filter(([, value]) => Boolean(value));

  return <>
    {(payload.summary || image || payload.body || populated.length > 0) && <section className="website-panel website-wide">
      {payload.summary && <p className="website-summary">{payload.summary}</p>}
      {image && <SiteMedia src={image} alt={payload.coverAlt || payload.title || ""} className="website-cover" priority />}
      <BodyText text={payload.body} activeSections={activeSections} locales={locales} images preview={preview} home={home} />
      {!!populated.length && <dl className="website-facts">{populated.map(([label, value]) => <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}</dl>}
    </section>}
    <ContentModules modules={payload.modules} activeSections={activeSections} preview={preview} translationLocale={translationLocale} />
  </>;
}
