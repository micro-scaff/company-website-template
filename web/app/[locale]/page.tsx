/**
 * 展示当前语言的栏目业务页面和独立运行时的原有骨架。
 */
import { renderBusinessPage } from "@/components/site/business-page";
import { createBusinessMetadata, type LocalePageProps } from "@/lib/business-data";
import { getApiOrigin } from "@/lib/go-api";
import { getTranslations } from "next-intl/server";
import { createPageMetadata } from "@/lib/metadata";
import { PlaceholderSection } from "@/components/site/placeholder-section";
import { PageLayout } from "@/components/site/page-layout";

/**
 * 生成本语言的栏目元信息。
 * @param props 路由语言参数。
 * @returns 公开内容或本地骨架的元信息。
 */
export async function generateMetadata({ params }: LocalePageProps) {
  const { locale } = await params;
  return getApiOrigin() ? createBusinessMetadata("home", locale) : createPageMetadata("home");
}

/**
 * 输出当前栏目。
 * @param props 语言及查询参数。
 * @returns 当前语言的页面内容。
 */
export default async function Page(props: LocalePageProps) {
  if (getApiOrigin()) return renderBusinessPage("home", props);

  const page = await getTranslations("Pages");
  const section = await getTranslations("Sections");

  // 仅声明模块布局和真实跳转入口；表单、列表等仍为结构占位。
  return (
    <PageLayout home title={page("home")}>
      <PlaceholderSection title={section("banner")} tone="blue" wide hero />
      <PlaceholderSection title={section("positioning")} tone="gray" />
      <PlaceholderSection title={section("services")} tone="green" href="/services" />
      <PlaceholderSection title={section("serviceChain")} tone="peach" wide />
      <PlaceholderSection title={section("advantages")} tone="purple" />
      <PlaceholderSection title={section("partnershipModel")} tone="yellow" href="/partners" />
      <PlaceholderSection title={section("consultation")} tone="teal" href="/contact#consultation" wide />
    </PageLayout>
  );
}
