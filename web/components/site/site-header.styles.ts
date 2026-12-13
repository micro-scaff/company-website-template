/**
 * 定义公开站点头部、品牌和移动菜单的布局。
 */
import styled from "styled-components";
import { Link } from "@/i18n/navigation";
import { containerStyles } from "./shared.styles";

export const Header = styled.header`
  position: sticky;
  top: 0;
  z-index: 10;
  background: rgb(255 255 255 / 0.88);
  backdrop-filter: blur(16px) saturate(150%);
  border-bottom: 1px solid var(--border-subtle);
`;

export const HeaderInner = styled.div`
  ${containerStyles}
  min-height: 80px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  @media (max-width: 1200px) {
    min-height: 72px;
    flex-wrap: wrap;
    padding-block: 16px;
  }
`;

export const LogoLink = styled(Link)`
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 18px;
  font-weight: 700;
  text-decoration: none;
  letter-spacing: -0.03em;
  max-width: min(100%, 270px);
  overflow-wrap: anywhere;
  & span {
    display: grid;
    place-items: center;
    flex: 0 0 36px;
    width: 36px;
    height: 36px;
    border-radius: 11px;
    color: #fff;
    background: linear-gradient(135deg, var(--accent), #0f172a);
    box-shadow: 0 8px 18px rgb(3 105 161 / 0.22);
  }
`;

export const DesktopNav = styled.nav`
  display: flex;
  align-items: center;
  gap: 18px;
  @media (max-width: 1200px) { display: none; }
`;

// 使用原生 details，保留键盘可操作性和现有折叠行为。
export const MobileMenu = styled.details`
  display: none;
  @media (max-width: 1200px) {
    display: block;
    & summary {
      min-height: 44px;
      padding: 9px 14px;
      border: 1px solid var(--border);
      border-radius: 10px;
      cursor: pointer;
      font-size: 14px;
      font-weight: 700;
      list-style: none;
      transition: border-color 180ms ease, background 180ms ease;
    }
    & summary::-webkit-details-marker { display: none; }
    & summary:hover { border-color: var(--accent); background: var(--accent-soft); }
    &[open] { width: 100%; margin-left: 0; padding-top: 4px; }
    &[open] summary { width: fit-content; margin-left: auto; }
    & nav { padding-top: 8px; }
  }
`;
