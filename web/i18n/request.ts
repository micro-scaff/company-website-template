/**
 * 为已启用语言读取官网字典，并保留独立运行时的三份本地词典。
 */
import * as rootParams from "next/root-params";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { GoApiError, getApiOrigin, getPublicSite } from "@/lib/go-api";
import { routing } from "./routing";

export default getRequestConfig(async ({ locale: explicitLocale }) => {
  const locale = explicitLocale ?? await rootParams.locale();
  const bundled = hasLocale(routing.locales, locale)
    ? (await import(`../messages/${locale}.json`)).default as Record<string, Record<string, string>>
    : undefined;

  if (!getApiOrigin()) {
    if (!bundled) notFound();
    return { locale, messages: bundled };
  }

  let dictionary: Record<string, Record<string, string>> = {};
  try {
    dictionary = (await getPublicSite(locale)).dictionary ?? {};
  } catch (error) {
    if (!(error instanceof GoApiError) || error.status !== 404 || !bundled) throw error;
  }
  const messages = { ...bundled, ...dictionary };
  for (const [group, values] of Object.entries(dictionary)) {
    messages[group] = { ...bundled?.[group], ...values };
  }
  return { locale, messages };
});
