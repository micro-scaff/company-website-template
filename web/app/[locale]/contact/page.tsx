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
  return getApiOrigin() ? createBusinessMetadata("contact", locale) : createPageMetadata("contact");
}

/**
 * 输出当前栏目。
 * @param props 语言及查询参数。
 * @returns 当前语言的页面内容。
 */
export default async function Page(props: LocalePageProps) {
  if (getApiOrigin()) return renderBusinessPage("contact", props);

  const page = await getTranslations("Pages");
  const section = await getTranslations("Sections");

  // 仅声明模块布局和真实跳转入口；表单、列表等仍为结构占位。
  return (
    <PageLayout title={page("contact")}>
      <PlaceholderSection title={section("globalContacts")} tone="blue" />
      <PlaceholderSection title={section("address")} tone="green" />
      <PlaceholderSection title={section("email")} tone="purple" />
      <PlaceholderSection title={section("qr")} tone="peach" />
      <PlaceholderSection title={section("consultationForm")} tone="teal" wide id="consultation" />
    </PageLayout>
  );
}
