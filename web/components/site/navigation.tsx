"use client";

/**
 * 渲染当前语言的栏目导航和移动端菜单交互。
 */
import { usePathname } from "@/i18n/navigation";
import { getNavigationCurrent } from "@/lib/navigation";
import { resolveSiteHref } from "@/lib/site-paths";
import { NavLink, NavLinks } from "./navigation.styles";

type NavigationProps = {
  items: ReadonlyArray<{ key?: string; label: string; href: string; target?: string }>;
  locales?: readonly string[];
  mobile?: boolean;
};

/**
 * 渲染栏目链接并处理当前栏目高亮与移动菜单关闭。
 * @param props 当前语言的栏目、站点语言及移动菜单选项。
 * @returns 已过滤无效链接的导航。
 */
export function Navigation({ items, locales, mobile = false }: NavigationProps) {
  const pathname = usePathname();

  return (
    <NavLinks data-mobile={mobile}>
      {items.map(({ key, label, href, target }) => {
        const link = resolveSiteHref(href, locales);
        if (!link) return null;
        return <NavLink key={key ?? href} href={link.href} target={target === "_blank" ? "_blank" : undefined}
          rel={target === "_blank" ? "noopener noreferrer" : undefined}
          aria-current={link.external ? undefined : getNavigationCurrent(pathname, link.href.split(/[?#]/)[0])}
          onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>
          {label}
        </NavLink>;
      })}
    </NavLinks>
  );
}
