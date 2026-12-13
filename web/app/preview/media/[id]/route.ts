/**
 * 从同源预览地址读取当前授权会话可见的草稿图片。
 */
import { cookies } from "next/headers";
import { sessionCookieName, sessionHeader } from "@/lib/go-api";
import { relayMedia } from "@/lib/local-go-proxy";
import { isResourceId } from "@/lib/site-paths";

/**
 * 向已配置的 Go 服务出示单个会话凭据并读取草稿媒体。
 * @param request 当前 HTTP 请求。
 * @param context 媒体路由参数。
 * @returns 当前会话可读的图片或错误响应。
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  if (!isResourceId(id)) return new Response(null, { status: 404, headers });
  const cookie = sessionHeader((await cookies()).get(sessionCookieName)?.value);
  if (!cookie) return new Response(null, { status: 401, headers });
  const response = await relayMedia(`/api/v1/admin/media/${encodeURIComponent(id)}`, cookie);
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
}
