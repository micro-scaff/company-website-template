/**
 * 从同源路径读取经 Go 判断仍可公开访问的媒体。
 */
import { relayMedia } from "@/lib/local-go-proxy";
import { isResourceId } from "@/lib/site-paths";

/**
 * 校验媒体标识并代理 Go 的公开图片。
 * @param request 当前 HTTP 请求。
 * @param context 媒体路由参数。
 * @returns 同源图片或错误响应。
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!isResourceId(id)) return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  return relayMedia(`/media/${encodeURIComponent(id)}`);
}
