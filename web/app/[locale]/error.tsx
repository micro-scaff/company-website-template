"use client";

/**
 * 为公开 API 短暂故障提供可重试页面，避免与缺译状态混淆。
 */
import { RequestErrorContent, useRequestErrorCopy } from "@/components/site/request-error";

/**
 * 用已有的本地文案报告上游故障，允许重新请求页面。
 * @param props Next 错误边界的重试入口。
 * @returns 可重试的故障状态。
 */
export default function RequestError({ retry }: { retry: () => void }) {
  const { copy } = useRequestErrorCopy();
  return <RequestErrorContent copy={copy} retry={retry} />;
}
