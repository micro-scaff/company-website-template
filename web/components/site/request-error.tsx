"use client";

/**
 * 以随应用提供的文案呈现官网错误和重试入口。
 */
import { usePathname } from "next/navigation";
import zh from "@/messages/zh-CN.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";

/**
 * 根据当前路径选择不依赖 Go 服务的错误提示语言。
 * @returns 错误文案及对应的 HTML 语言。
 */
export function useRequestErrorCopy() {
  const language = usePathname()?.split("/")[1]?.split("-")[0].toLowerCase();
  if (language === "en") return { lang: "en", copy: en.Business };
  if (language === "es") return { lang: "es", copy: es.Business };
  return { lang: "zh-CN", copy: zh.Business };
}

/**
 * 显示故障说明并允许重新读取页面数据。
 * @param props 错误文案及 Next 重试回调。
 * @returns 可重试的错误内容。
 */
export function RequestErrorContent({ copy, retry }: { copy: { networkError: string; retry: string }; retry: () => void }) {
  return <section className="website-panel" role="alert"><h1>{copy.networkError}</h1>
    <button type="button" className="website-button" onClick={retry}>{copy.retry}</button>
  </section>;
}
