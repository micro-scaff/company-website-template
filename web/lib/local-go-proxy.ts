/**
 * 为独立运行的 Next 服务转发指定的媒体读取和访客提交。
 */
import { GoApiError, requestGo } from "./go-api";

/**
 * 仅转发公开渲染所需的安全响应头。
 * @param response Go 返回的 HTTP 响应。
 * @returns 透传状态、内容流和受限响应头的同源响应。
 */
export function copyGoResponse(response: Response) {
  if (response.status >= 300 && response.status < 400) return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  for (const name of ["Content-Type", "Retry-After"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(response.body, { status: response.status, headers });
}

/**
 * 将允许的图片读取转发至 Go 并透传认证结果。
 * @param path 校验过的公开或管理媒体路径。
 * @param cookie 可选的预览会话凭据。
 * @returns 图片或错误响应。
 */
export async function relayMedia(path: string, cookie?: string) {
  try {
    const response = await requestGo(path, { headers: cookie ? { Cookie: cookie } : {} });
    const type = response.headers.get("Content-Type");
    if (response.ok && !["image/jpeg", "image/png", "image/gif", "image/webp"].includes(type ?? "")) {
      return new Response(null, { status: 502, headers: { "Cache-Control": "no-store" } });
    }
    return copyGoResponse(response);
  } catch (error) {
    return new Response(null, { status: error instanceof GoApiError ? error.status : 502, headers: { "Cache-Control": "no-store" } });
  }
}

/**
 * 在配置的上限内读取公开表单请求体。
 * @param body 来自浏览器的请求体。
 * @param maxBytes 允许转发的最大字节数。
 * @returns 请求字节，达到上限或读取失败时抛错。
 */
export async function readLimitedBody(body: ReadableStream<Uint8Array> | null, maxBytes: number) {
  if (!body) return new Uint8Array(0);
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > maxBytes) {
        await reader.cancel();
        throw new GoApiError(413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
