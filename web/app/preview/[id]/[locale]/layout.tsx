/**
 * 提供独立的预览文档、内容语言和官网公共样式。
 */
import type { Metadata } from "next";
import { StyledComponentsRegistry } from "@/components/providers/styled-components-registry";
import "../../../globals.css";
import "../../../business.css";

export const metadata: Metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * 装饰受保护草稿的预览根布局。
 * @param props 草稿语言和页面组件。
 * @returns 独立预览 HTML 文档。
 */
export default async function PreviewLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return <html lang={locale}><body><StyledComponentsRegistry><main className="website-preview">{children}</main></StyledComponentsRegistry></body></html>;
}
