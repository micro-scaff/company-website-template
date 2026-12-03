import styled from "styled-components";
import { Link } from "@/i18n/navigation";

// 有限状态使用 data 属性，避免每种状态生成一套动态样式。
export const NavLinks = styled.div`
  display: flex;
  align-items: center;
  gap: 6px;
  @media (max-width: 1200px) {
    &[data-mobile="true"] {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      padding: 12px;
      border: 1px solid var(--border-subtle);
      border-radius: 14px;
      background: var(--surface);
      box-shadow: var(--shadow-sm);
    }
    &[data-mobile="true"] a { white-space: normal; overflow-wrap: anywhere; }
  }
`;

export const NavLink = styled(Link)`
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  padding: 10px 12px;
  border-radius: 9px;
  white-space: nowrap;
  transition: color 180ms ease, background 180ms ease;
  &:hover { color: var(--accent-strong); background: var(--surface-soft); }
  &[aria-current] { color: var(--accent-strong); background: var(--accent-soft); }
`;
