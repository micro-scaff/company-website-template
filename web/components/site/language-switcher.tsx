"use client";

/**
 * 通过整页语言切换同步根节点语言、书写方向和页面数据。
 */
import { useTransition } from "react";
import { useLocale } from "next-intl";
import { usePathname } from "@/i18n/navigation";
import { localeNames, routing } from "@/i18n/routing";
import { getLocaleSwitchHref } from "@/lib/navigation";
import type { SiteLanguage } from "@/lib/go-api";
import { localizedPath } from "@/lib/site-paths";
import { LanguageSelect } from "./language-switcher.styles";

/**
 * 切换语言时保留路径、查询参数和锚点。
 * @param props 选择框标签和当前可用语言。
 * @returns 当前语言选择框。
 */
export function LanguageSwitcher({ label, languages }: { label: string; languages?: SiteLanguage[] }) {
  const locale = useLocale();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const options = languages ?? routing.locales.map((code) => ({ code, displayName: localeNames[code], enabled: true }));

  return (
    <LanguageSelect
      aria-label={label}
      value={locale}
      disabled={pending}
      onChange={(event) => {
        const nextLocale = event.target.value;
        if (!options.some(({ code, enabled }) => code === nextLocale && enabled)) return;
        const href = getLocaleSwitchHref(localizedPath(nextLocale, pathname || "/"), window.location.search, window.location.hash);
        startTransition(() => window.location.assign(href));
      }}
    >
      {options.filter(({ enabled }) => enabled).map(({ code, displayName }) => <option key={code} value={code}>{displayName}</option>)}
    </LanguageSelect>
  );
}
