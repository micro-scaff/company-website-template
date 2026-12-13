/**
 * 独立运行时的结构详情示例；业务模式的详情使用稳定内容 ID。
 */
import { notFound } from "next/navigation";
import { getApiOrigin } from "@/lib/go-api";
import { getTranslations } from "next-intl/server";
import { createPageMetadata } from "@/lib/metadata";
import { PlaceholderSection } from "@/components/site/placeholder-section";
import { PageLayout } from "@/components/site/page-layout";

// 页面标题随当前语言生成，不在路由文件中硬编码展示文案。
export async function generateMetadata() {
  return createPageMetadata("productDetail");
}

export default async function Page() {
  if (getApiOrigin()) notFound();
  const page = await getTranslations("Pages");
  const section = await getTranslations("Sections");

  // 仅声明模块布局和真实跳转入口；表单、列表等仍为结构占位。
  return (
    <PageLayout title={page("productDetail")} parent={{ label: page("products"), href: "/products" }}>
      <PlaceholderSection title={section("productIntro")} tone="blue" wide hero />
      <PlaceholderSection title={section("productImages")} tone="gray" />
      <PlaceholderSection title={section("scope")} tone="green" />
      <PlaceholderSection title={section("price")} tone="yellow" />
      <PlaceholderSection title={section("sla")} tone="purple" />
      <PlaceholderSection title={section("customers")} tone="peach" wide />
      <PlaceholderSection title={section("consultation")} tone="teal" href="/contact#consultation" />
      <PlaceholderSection title={section("backProducts")} tone="pink" href="/products" />
    </PageLayout>
  );
}
