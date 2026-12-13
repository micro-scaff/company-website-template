/**
 * 将公开 Go 数据渲染为官网栏目、详情和可提交表单。
 */
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getPublicContent, getPublicList, GoApiError, mediaPath, type ContentPayload, type LeadKind, type PublishedContent, type SiteData } from "@/lib/go-api";
import { isListSection, resolveBusinessEntry, type LocalePageProps } from "@/lib/business-data";
import { getAvailableSections, isResourceId, localizedPath, parsePageNumber, resolveSiteHref, sectionKinds, sectionPath, type DetailSection, type SectionKey } from "@/lib/site-paths";
import { PageLayout } from "./page-layout";
import { ContactDetails } from "./contact-details";
import { BodyText, ContentBody, ContentModules, displayPrice } from "./content-body";
import { LeadForm } from "./lead-form";
import { SiteMedia } from "./site-media";
import { TextLink } from "./shared.styles";

/**
 * 输出可在新闻筛选或分页中保留的栏目 URL。
 * @param section 当前栏目。
 * @param page 目标页码。
 * @param categoryId 可选分类。
 * @returns 不含语言前缀的栏目地址。
 */
function listHref(section: DetailSection, page: number, categoryId?: string) {
  const query = new URLSearchParams();
  if (categoryId) query.set("categoryId", categoryId);
  if (page > 1) query.set("page", String(page));
  return `${sectionPath(section)}${query.size ? `?${query}` : ""}`;
}

/**
 * 显示已发布栏目数据、可用分类和分页入口。
 * @param props 列表栏目、站点公开配置和查询参数。
 * @returns 当页公开内容、列表状态及在招岗位的登记入口。
 */
async function Listing({ section, site, query }: { section: DetailSection; site: SiteData; query: Awaited<LocalePageProps["searchParams"]> }) {
  const { locale } = site;
  const copy = await getTranslations({ locale, namespace: "Business" });
  const page = parsePageNumber(query.page);
  const categoryId = section === "news" && typeof query.categoryId === "string" && isResourceId(query.categoryId) ? query.categoryId : undefined;
  const [list, categories] = await Promise.all([
    getPublicList(sectionKinds[section], locale, page, categoryId),
    section === "news" ? getPublicList("category", locale, 1, undefined, 50) : undefined,
  ]);
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const jobs = section === "careers" ? list.items.map(({ id, payload }) => ({ id, label: payload.title || id })) : [];
  return <section className="website-wide">
    {!!categories?.items?.length && <nav className="website-filters" aria-label={copy("allCategories")}>
      <Link href={listHref(section, 1)} aria-current={categoryId ? undefined : "page"}>{copy("allCategories")}</Link>
      {categories.items.map(({ id, payload }) => <Link key={id} href={listHref(section, 1, id)} aria-current={id === categoryId ? "page" : undefined}>{payload.title}</Link>)}
    </nav>}
    {list.items?.length ? <div className="website-list">
      {list.items.map((content) => <ContentCard key={content.id} content={content} section={section} />)}
    </div> : <div className="website-panel"><p>{copy("empty")}</p>
      {(categoryId || page > 1) && <TextLink href={listHref(section, 1)}>{copy("clearFilter")}</TextLink>}
    </div>}
    {pages > 1 && <nav className="website-pagination" aria-label={copy("pageInfo", { page, total: pages })}>
      {page > 1 && <Link href={listHref(section, Math.min(pages, page - 1), categoryId)}>{copy("previous")}</Link>}
      <span>{copy("pageInfo", { page, total: pages })}</span>
      {page < pages && <Link href={listHref(section, page + 1, categoryId)}>{copy("next")}</Link>}
    </nav>}
    {jobs.length > 0 && <PublishedForm site={site} type="application" options={jobs} />}
  </section>;
}

/**
 * 用文章语言显示发布日，保留供搜索引擎读取的原始日期。
 * @param props 公开的新闻记录及可选布局类名。
 * @returns 按 UTC 解释的日历日期，缺少时返回 null。
 */
function NewsDate({ content, className }: { content: PublishedContent; className?: string }) {
  const value = content.payload.fields?.publishedDate || content.publishedAt?.slice(0, 10);
  if (!value) return null;

  const date = new Date(`${value}T00:00:00Z`);
  let label = value;
  if (!Number.isNaN(date.valueOf())) {
    try {
      label = new Intl.DateTimeFormat(content.locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  return <time className={className} dateTime={value}>{label}</time>;
}

/**
 * 在业务列表中显示稳定详情入口、公开摘要和封面。
 * @param props 发布内容及其栏目。
 * @returns 当前条目的列表卡片。
 */
async function ContentCard({ content, section }: { content: PublishedContent; section: DetailSection }) {
  const cover = mediaPath(content.payload.coverId);
  const fields = content.payload.fields;
  const t = await getTranslations({ locale: content.locale, namespace: "Business" });
  const price = section === "products" ? displayPrice(fields, t("priceInquiry")) : "";
  return <article className="website-panel website-card">
    {cover && <SiteMedia src={cover} alt={content.payload.coverAlt || content.payload.title || ""} className="website-card-image" />}
    <h2><Link href={`${sectionPath(section)}/${encodeURIComponent(content.id)}`}>{content.payload.title}</Link></h2>
    {section === "news" && <NewsDate content={content} />}
    {content.payload.summary && <p>{content.payload.summary}</p>}
    {price && <p className="website-summary">{price}</p>}
  </article>;
}

/**
 * 读取可选且仍公开的咨询关联项及其展示名称。
 * @param locale 当前语言。
 * @param related 候选资源 ID。
 * @param kind 请求来源中的候选内容类型。
 * @returns 已公开关联项或 undefined。
 */
async function contactRelated(locale: string, related?: string | string[], kind?: string | string[]) {
  if (typeof related !== "string" || !isResourceId(related) || (kind !== "service" && kind !== "product")) return undefined;
  try {
    const content = await getPublicContent(kind, related, locale);
    return { id: content.id, label: content.payload.title || content.id };
  } catch (error) {
    if (error instanceof GoApiError && error.status === 404) return undefined;
    throw error;
  }
}

/**
 * 组合表单的服务端文案、关联内容和配置隐私条款。
 * @param props 公开站点、表单类型、关联对象及可选业务或岗位。
 * @returns 本地化的可交互表单。
 */
async function PublishedForm({ site, type, related, options }: {
  site: SiteData;
  type: LeadKind;
  related?: { id: string; label: string };
  options?: { id: string; label: string }[];
}) {
  const t = await getTranslations({ locale: site.locale, namespace: "Business" });
  const sections = await getTranslations({ locale: site.locale, namespace: "Sections" });
  const fields = site.brand?.fields;
  const privacyLink = resolveSiteHref(fields?.privacyUrl, site.availableLocales);
  const privacyHref = privacyLink && (privacyLink.external || privacyLink.href.startsWith("#")
    ? privacyLink.href : localizedPath(site.locale, privacyLink.href));
  const privacy = fields?.privacyText || fields?.privacyUrl
    ? { text: fields.privacyText || t("privacy"), href: privacyHref } : undefined;
  const title = sections(type === "application" ? "jobForm" : type === "partnership" ? "partnerForm" : "consultationForm");
  return <LeadForm key={related?.id ?? type} id={type} type={type} locale={site.locale} title={title} related={related} options={options} privacy={privacy} labels={{
    name: t("name"), phone: t("phone"), email: t("email"), company: t("company"), country: t("country"), intent: t("intent"),
    message: t("message"), privacyAccepted: t("privacy"), relatedId: type === "application" ? sections("jobInfo") : t("related"), contactRequired: t("contactRequired"),
    submit: t("submit"), submitting: t("submitting"), success: t("success", { id: "{id}" }), invalid: t("formInvalid"),
    unavailable: t("networkError"), closed: t("errorClosed"), limited: t("errorLimit"), conflict: t("errorConflict"),
    noRelated: type === "application" ? sections("jobList") : t("purpose"),
  }} />;
}

/**
 * 组合固定页面的已发布模块及关联数据。
 * @param props 当前站点、固定栏目、正文和咨询查询参数。
 * @returns 固定页面或附带已发布联系方式的咨询区域。
 */
async function SectionContent({ section, site, payload = {}, query }: {
  section: SectionKey;
  site: SiteData;
  payload?: ContentPayload;
  query: Awaited<LocalePageProps["searchParams"]>;
}) {
  const active = getAvailableSections(site);
  if (section === "home") {
    const modules = site.modules ?? payload.modules;
    return <>
      <ContentBody payload={{ ...payload, modules: undefined }} kind="page" activeSections={active} home />
      <ContentModules modules={modules} activeSections={active} home />
    </>;
  }
  if (section === "contact") {
    const [related, services, products] = await Promise.all([
      contactRelated(site.locale, query.related, query.kind),
      active.includes("services") ? getPublicList("service", site.locale, 1, undefined, 50) : undefined,
      active.includes("products") ? getPublicList("product", site.locale, 1, undefined, 50) : undefined,
    ]);
    const options = [...(services?.items ?? []), ...(products?.items ?? [])].map(({ id, payload }) => ({ id, label: payload.title || id }));
    const fields = { ...site.brand?.fields, ...payload.fields };
    const labels = await getTranslations({ locale: site.locale, namespace: "Sections" });
    return <>
      <ContentBody payload={payload} kind="page" activeSections={active} />
      <ContactDetails fields={fields} contacts={site.brand?.contacts} locale={site.locale} locales={site.availableLocales}
        className="website-panel website-wide" copy={{ address: labels("address"), qr: labels("qr") }} showQr />
      {fields.formDescription && <div className="website-wide"><BodyText text={fields.formDescription} activeSections={active} locales={site.availableLocales} /></div>}
      <PublishedForm site={site} type="consultation" related={related} options={options} />
    </>;
  }
  return <>
    <ContentBody payload={payload} kind="page" activeSections={active} />
    {payload.fields?.formDescription && <div className="website-wide"><BodyText text={payload.fields.formDescription} activeSections={active} locales={site.availableLocales} /></div>}
    {section === "partners" && <PublishedForm site={site} type="partnership" />}
  </>;
}

/**
 * 渲染已通过公开性检查的栏目以及列表、固定正文和表单。
 * @param section 官网栏目。
 * @param props 语言与列表查询。
 * @returns 官网栏目页面。
 */
export async function renderBusinessPage(section: SectionKey, { params, searchParams }: LocalePageProps) {
  const { locale } = await params;
  const { site, menu, content } = await resolveBusinessEntry(section, locale);
  const t = await getTranslations({ locale, namespace: "Pages" });
  const query = await searchParams;
  return <PageLayout home={section === "home"} title={content?.payload.title || menu?.label || t(section)}>
    {content && <SectionContent section={section} site={site} payload={content.payload} query={query} />}
    {isListSection(section) && <Listing section={section} site={site} query={query} />}
  </PageLayout>;
}

/**
 * 输出当前发布的详情页，以及业务咨询、岗位申请及返回入口。
 * @param section 提供详情的官网栏目。
 * @param locale 目标语言。
 * @param id 当前内容的稳定 ID。
 * @returns 官网公开详情。
 */
export async function renderBusinessDetail(section: DetailSection, locale: string, id: string) {
  const { site, menu, content } = await resolveBusinessEntry(section, locale, id);
  if (!content) return null;
  const t = await getTranslations({ locale, namespace: "Pages" });
  const copy = await getTranslations({ locale, namespace: "Sections" });
  const business = await getTranslations({ locale, namespace: "Business" });
  const active = getAvailableSections(site);
  const title = content.payload.title || menu?.label || t(section);
  const column = sectionPath(section);
  const inquiry = active.includes("contact") && (section === "services" || section === "products");
  const hasColumn = active.includes(section) && (section !== "careers" || site.availableSections !== undefined || await hasPublicCareersPage(locale));
  const acceptsApplications = section === "careers" && content.payload.open && hasColumn;
  const home = hasColumn ? undefined : await getTranslations({ locale, namespace: "Common" });
  return <PageLayout title={title} parent={hasColumn ? { label: menu?.label || t(section), href: column } : undefined}>
    {section === "news" && <NewsDate className="website-wide" content={content} />}
    <ContentBody payload={content.payload} kind={content.kind} activeSections={active} />
    {inquiry && <TextLink href={`/contact?${new URLSearchParams({ related: content.id, kind: content.kind })}#consultation`}>{content.payload.fields?.consultationLabel || copy("consultation")}</TextLink>}
    {section === "careers" && (acceptsApplications ? <PublishedForm site={site} type="application" related={{ id: content.id, label: title }} />
      : <p className="website-wide">{business("jobClosed")}</p>)}
    {hasColumn ? <TextLink href={column}>{business("backToSection")}</TextLink>
      : <TextLink href="/">{home?.("backHome")}</TextLink>}
  </PageLayout>;
}

/**
 * 判断当前语言的招聘固定页是否仍能接收应聘登记。
 * @param locale 当前岗位详情的语言。
 * @returns 招聘页仍公开时返回真。
 */
async function hasPublicCareersPage(locale: string) {
  try {
    await getPublicContent("page", "careers", locale);
    return true;
  } catch (error) {
    if (error instanceof GoApiError && error.status === 404) return false;
    throw error;
  }
}
