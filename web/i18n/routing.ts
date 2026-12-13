/**
 * 定义官网启用的语言、URL 前缀及语言原生名称。
 */
import { defineRouting } from "next-intl/routing";

// 所有语言路由集中声明；新增语言时同时补充 messages 文件和原生语言名称。
export const routing = defineRouting({
  locales: ["zh-CN", "en", "es"],
  defaultLocale: "zh-CN",
  localePrefix: "always",
  // 无语言前缀时始终进入默认语言，避免浏览器语言影响骨架验收。
  localeDetection: false,
  // 语言替代地址统一由页面元信息使用公开站点来源生成。
  alternateLinks: false,
});

export type SiteLocale = (typeof routing.locales)[number];

export const localeNames: Record<SiteLocale, string> = {
  "zh-CN": "简体中文",
  en: "English",
  es: "Español",
};
