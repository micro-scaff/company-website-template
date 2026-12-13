/**
 * 展示通过已发布状态及语言校验的官网内容详情。
 */
import { notFound } from "next/navigation";
import { renderBusinessDetail } from "@/components/site/business-page";
import { createBusinessMetadata, type DetailPageProps } from "@/lib/business-data";
import { getApiOrigin } from "@/lib/go-api";

/**
 * 为稳定 ID 的详情创建 SEO 元信息。
 * @param props 当前语言和内容 ID。
 * @returns 目标语言的公开元信息。
 */
export async function generateMetadata({ params }: DetailPageProps) {
  const { locale, id } = await params;
  if (!getApiOrigin()) notFound();
  return createBusinessMetadata("services", locale, id);
}

/**
 * 渲染目标语言的已发布详情。
 * @param props 当前语言和内容 ID。
 * @returns 当前内容详情。
 */
export default async function Page({ params }: DetailPageProps) {
  const { locale, id } = await params;
  if (!getApiOrigin()) notFound();
  return renderBusinessDetail("services", locale, id);
}
