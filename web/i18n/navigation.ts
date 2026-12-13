/**
 * 为官网生成始终含语言前缀的链接，支持管理端新启用的语言。
 */
import { createNavigation } from "next-intl/navigation";

export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation({ localePrefix: "always", localeDetection: false, localeCookie: false });
