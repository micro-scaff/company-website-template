"use client";

/**
 * 在站点根布局读取失败时提供完整的可重试文档。
 */
import { RequestErrorContent, useRequestErrorCopy } from "@/components/site/request-error";
import "./globals.css";
import "./business.css";

/**
 * 在根布局之外渲染故障页面。
 * @param props Next 提供的重新请求回调。
 * @returns 带本地文案和重试控件的文档。
 */
export default function GlobalError({ retry }: { retry: () => void }) {
  const { lang, copy } = useRequestErrorCopy();
  return <html lang={lang}>
    <body>
      <title>{copy.networkError}</title>
      <main className="website-error"><RequestErrorContent copy={copy} retry={retry} /></main>
    </body>
  </html>;
}
