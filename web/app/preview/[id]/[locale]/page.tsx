/**
 * 通过已验证的会话预览指定草稿或当前生效的发布版本。
 */
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDraft, GoApiError, sessionCookieName, sessionHeader, type Draft } from "@/lib/go-api";
import { isResourceId } from "@/lib/site-paths";
import { ContentBody } from "@/components/site/content-body";
import { ContactDetails } from "@/components/site/contact-details";
import { PageTitle } from "@/components/site/shared.styles";
import zh from "@/messages/zh-CN.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";

const publicationPreview = { "zh-CN": "发布版预览", en: "Published version preview", es: "Vista previa de la versión publicada" };

/**
 * 核对当前生效的发布 ID 或草稿版本，再渲染对应的只读快照。
 * @param props 内容 ID、语言及草稿版本或发布 ID。
 * @returns 不参与收录的预览页面。历史发布 ID 和下架版本返回 404。
 */
export default async function Preview({ params, searchParams }: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ revision?: string | string[]; publication?: string | string[] }>;
}) {
  const { locale, id } = await params;
  const { revision, publication } = await searchParams;
  if (!isResourceId(id) || !/^[a-z]{2,8}(?:-[a-z\d]{1,8})*$/i.test(locale)) notFound();
  if (publication !== undefined && (revision !== undefined || typeof publication !== "string" || !isResourceId(publication))) notFound();
  const cookie = sessionHeader((await cookies()).get(sessionCookieName)?.value);
  if (!cookie) notFound();
  const translatedLocale = locale === "en" || locale === "es" ? locale : "zh-CN";
  const messages = translatedLocale === "en" ? en : translatedLocale === "es" ? es : zh;
  const copy = messages.Business;
  let draft: Draft;
  try {
    draft = await getDraft(id, locale, cookie);
  } catch (error) {
    if (error instanceof GoApiError && [401, 403, 404].includes(error.status)) notFound();
    throw error;
  }
  const published = publication === undefined ? undefined : draft.publication;
  if (publication !== undefined && published?.id !== publication) notFound();
  if (!published && !draft.revision) notFound();
  if (revision !== undefined && (typeof revision !== "string" || revision !== String(draft.revision))) {
    return <div className="website-panel" role="alert">{copy.previewConflict}</div>;
  }
  const payload = published?.payload ?? draft.payload;
  const version = published?.draftRevision ?? draft.revision;
  const label = published ? publicationPreview[translatedLocale] : copy.openPreview;
  return <>
    <p className="website-preview-alert">{label} · {locale} · {copy.draftVersion.replace("{revision}", String(version))}</p>
    <PageTitle>{payload.title || payload.fields?.companyName}</PageTitle>
    <div className="website-preview-content">
      <ContentBody payload={payload} kind={draft.kind} preview translationLocale={translatedLocale} />
      {draft.kind === "site_config" && draft.key === "site" && <ContactDetails fields={payload.fields} contacts={payload.contacts}
        locale={locale} className="website-panel" copy={{ address: messages.Sections.address, qr: messages.Sections.qr }} showQr preview />}
    </div>
  </>;
}
