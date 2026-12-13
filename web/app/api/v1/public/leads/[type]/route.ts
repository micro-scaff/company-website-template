/**
 * 让本地 Next 服务以同源方式发送三类留资到 Go。
 */
import { GoApiError, requestGo } from "@/lib/go-api";
import { copyGoResponse, readLimitedBody } from "@/lib/local-go-proxy";

/**
 * 转发指定的公开 JSON 表单，保持幂等键和业务状态。
 * @param request 当前 HTTP 请求。
 * @param context 表单类型路由参数。
 * @returns Go 提交结果或同源转发错误。
 */
export async function POST(request: Request, context: { params: Promise<{ type: string }> }) {
  const { type } = await context.params;
  const headers = { "Cache-Control": "no-store" };
  if (!["consultation", "partnership", "application"].includes(type)) {
    return Response.json({ error: { code: "not_found" } }, { status: 404, headers });
  }
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json") {
    return Response.json({ error: { code: "unsupported_media_type" } }, { status: 415, headers });
  }
  try {
    const body = await readLimitedBody(request.body, 32 * 1024);
    const origin = request.headers.get("Origin");
    const upstream = await requestGo(`/api/v1/public/leads/${type}`, {
      method: "POST", body, headers: {
        "Content-Type": "application/json", "Idempotency-Key": request.headers.get("Idempotency-Key") ?? "",
        ...(origin ? { Origin: origin } : {}),
      },
    });
    return copyGoResponse(upstream);
  } catch (error) {
    const status = error instanceof GoApiError ? error.status : 502;
    return Response.json({ error: { code: status === 413 ? "request_too_large" : "unavailable" } }, { status, headers });
  }
}
