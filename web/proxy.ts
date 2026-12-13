/**
 * 转向官网当前默认语言，并在预览内容进入渲染前检查会话。
 */
import createMiddleware from "next-intl/middleware";
import { type NextRequest, NextResponse } from "next/server";
import { routing } from "./i18n/routing";
import { GoApiError, getApiOrigin, getGoData, getPublicLanguages, sessionCookieName, sessionHeader } from "./lib/go-api";
import { isSectionSegment } from "./lib/site-paths";

const bundledProxy = createMiddleware(routing);

/**
 * 返回预览不可访问的 HTTP 状态，并使用请求语言给出短提示。
 * @param locale 预览请求所用语言代码。
 * @param status 返回给浏览器的 HTTP 状态码。
 * @returns 禁止缓存和收录的响应。
 */
function previewUnavailable(locale: string, status: number) {
  const text = locale === "en" ? "Preview unavailable. Sign in to review drafts."
    : locale === "es" ? "Vista previa no disponible. Inicie sesión para revisar el borrador."
      : "预览暂不可用。请登录后台查看草稿。";
  return new NextResponse(text, { status, headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}

/**
 * 处理根路径和不含语言的已知栏目，并保护同源预览访问。
 * @param request 当前 Next 请求。
 * @returns 重定向、拒绝响应或交给 Next 的正常渲染请求。
 */
export default async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const [, first = "", second = "", third = ""] = pathname.split("/");
  if (first === "preview") {
    const cookie = sessionHeader(request.cookies.get(sessionCookieName)?.value);
    if (!getApiOrigin()) return previewUnavailable(third, 404);
    if (!cookie) return previewUnavailable(third, 401);
    if (second === "media") return NextResponse.next();
    try {
      await getGoData("/api/v1/admin/me", cookie);
    } catch (error) {
      const status = error instanceof GoApiError ? error.status : 502;
      return previewUnavailable(third, status === 401 || status === 403 ? status : 503);
    }
    const response = NextResponse.next();
    response.headers.set("Cache-Control", "no-store");
    response.headers.set("X-Robots-Tag", "noindex");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  if (!getApiOrigin()) return bundledProxy(request);

  const headers = new Headers(request.headers);
  headers.delete("x-website-section");
  if (third && isSectionSegment(second)) headers.set("x-website-section", second);

  if (!first || isSectionSegment(first)) {
    try {
      const { defaultLocale, languages } = await getPublicLanguages();
      if (first && languages.some(({ code, enabled }) => code === first && enabled)) return NextResponse.next({ request: { headers } });
      const url = request.nextUrl.clone();
      url.pathname = `/${encodeURIComponent(defaultLocale)}${pathname === "/" ? "" : pathname}`;
      return NextResponse.redirect(url);
    } catch {
      const retryPage = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>官网服务暂不可用</title></head><body><main><h1>官网服务暂不可用</h1><p lang="en">Site temporarily unavailable</p><a href="">重试 / Retry</a></main></body></html>';
      return new NextResponse(retryPage, {
        status: 503, headers: { "Cache-Control": "no-store", "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex" },
      });
    }
  }

  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!api|admin|media|preview|_next|_vercel|.*\\..*).*)", "/preview/:path*"],
};
