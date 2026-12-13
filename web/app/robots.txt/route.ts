/**
 * 公开爬虫规则与配置了域名的真实站点地图地址。
 */
import { getApiOrigin } from "@/lib/go-api";
import { getSiteOrigin } from "@/lib/metadata";

export const dynamic = "force-dynamic";

/**
 * 根据当前业务与域名配置输出 robots.txt。
 * @returns 包含爬取规则的文本响应。
 */
export function GET() {
  const origin = getApiOrigin() ? getSiteOrigin() : undefined;
  const rules = ["User-Agent: *", "Disallow: /admin", "Disallow: /preview", "Disallow: /api"];
  if (origin) rules.push(`Sitemap: ${origin}/sitemap.xml`);
  return new Response(`${rules.join("\n")}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
