/**
 * 为未进入语言布局的地址提供默认语言的全局 404 页面。
 */
import { routing } from "@/i18n/routing";
import { PageTitle } from "@/components/site/shared.styles";
import { GlobalHomeLink, GlobalNotFoundContent } from "./not-found.styles";
import "./globals.css";

/**
 * 使用默认语言的本地词典和可靠的首页入口。
 * @returns 完整的全局 404 文档。
 */
export default async function GlobalNotFound() {
  const messages = (await import(`../messages/${routing.defaultLocale}.json`)).default;
  return (
    <html lang={routing.defaultLocale}>
      <body>
        <GlobalNotFoundContent>
          <PageTitle>{messages.Common.notFound}</PageTitle>
          <GlobalHomeLink href="/">{messages.Common.backHome}</GlobalHomeLink>
        </GlobalNotFoundContent>
      </body>
    </html>
  );
}
