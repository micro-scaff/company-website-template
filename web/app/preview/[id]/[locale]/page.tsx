/**
 * 通过已验证的会话读取同一版本草稿并渲染只读预览。
 */
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { getDraft, GoApiError, sessionCookieName, sessionHeader, type Draft } from "@/lib/go-api";
import { isResourceId } from "@/lib/site-paths";
import { ContentBody } from "@/components/site/content-body";
import { PageTitle } from "@/components/site/shared.styles";
import zh from "@/messages/zh-CN.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";

/**
 * 校验管理员当前可读的草稿及要求的版本，版本不一致时仅展示提示。
 * @param props 内容 ID、语言及预览版本。
 * @returns 不参与收录的只读草稿页面。
 */
export default async function Preview({ params, searchParams }: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ revision?: string | string[] }>;
}) {
  const { locale, id } = await params;
  const { revision } = await searchParams;
  if (!isResourceId(id) || !/^[a-z]{2,8}(?:-[a-z\d]{1,8})*$/i.test(locale)) notFound();
  const cookie = sessionHeader((await cookies()).get(sessionCookieName)?.value);
  if (!cookie) notFound();
  const translatedLocale = locale === "en" || locale === "es" ? locale : "zh-CN";
  const copy = (translatedLocale === "en" ? en : translatedLocale === "es" ? es : zh).Business;
  let draft: Draft;
  try {
    draft = await getDraft(id, locale, cookie);
  } catch (error) {
    if (error instanceof GoApiError && [401, 403, 404].includes(error.status)) notFound();
    throw error;
  }
  if (!draft.revision) notFound();
  if (revision !== undefined && (typeof revision !== "string" || revision !== String(draft.revision))) {
    return <div className="website-panel" role="alert">{copy.previewConflict}</div>;
  }
  return <>
    <p className="website-preview-alert">{copy.openPreview} · {locale} · {copy.draftVersion.replace("{revision}", String(draft.revision))}</p>
    <PageTitle>{draft.payload.title}</PageTitle>
    <div className="website-preview-content"><ContentBody payload={draft.payload} kind={draft.kind} preview translationLocale={translatedLocale} /></div>
  </>;
}
