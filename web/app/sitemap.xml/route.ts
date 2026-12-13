/**
 * 使用 Go 返回的实时公开地址清单生成 XML 站点地图。
 */
import { getApiOrigin, getGoData, type Sitemap } from "@/lib/go-api";
import { getSiteOrigin } from "@/lib/metadata";

export const dynamic = "force-dynamic";

/**
 * 转义写入站点地图的 XML 文本。
 * @param value 要写入元素的内容。
 * @returns 可安全写入的 XML 文本。
 */
function xmlText(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

/**
 * 请求已发布清单，过滤非站点路径并返回 XML。
 * @returns 已发布站点地图、尚未启用时的 404 或上游故障响应。
 */
export async function GET() {
  const origin = getApiOrigin() ? getSiteOrigin() : undefined;
  if (!origin) return new Response(null, { status: 404 });
  try {
    const { entries } = await getGoData<Sitemap>("/api/v1/public/sitemap");
    const nodes = entries.filter(({ path, locale }) => path === `/${locale}` || path.startsWith(`/${locale}/`))
      .filter(({ path }) => /^\/[a-z\d-]+(?:\/[a-z\d_-]+){0,2}\/?$/i.test(path))
      .map(({ path, updatedAt }) => {
        const lastModified = updatedAt && !Number.isNaN(Date.parse(updatedAt)) ? `<lastmod>${xmlText(updatedAt)}</lastmod>` : "";
        return `<url><loc>${xmlText(new URL(path, origin).href)}</loc>${lastModified}</url>`;
      });
    return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${nodes.join("")}</urlset>`, {
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
