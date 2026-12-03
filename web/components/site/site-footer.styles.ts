import styled from "styled-components";
import { containerStyles } from "./shared.styles";

export const Footer = styled.footer`color: #fff; background: var(--footer-background);`;

export const FooterInner = styled.div`
  ${containerStyles}
  display: grid;
  grid-template-columns: 1fr 2fr;
  gap: 48px;
  padding-block: 64px;
  @media (max-width: 800px) {
    grid-template-columns: 1fr;
    gap: 24px;
    padding-block: 44px;
  }
`;

export const FooterTitle = styled.p`
  margin: 0 0 16px;
  font-size: 16px;
  font-size: 18px;
  font-weight: 700;
`;

/* 页脚深色背景上的主要联系入口保持清晰对比度。 */
export const FooterContact = styled.div`
  & a { color: #e0f2fe; }
  & a:hover { color: #fff; }
`;

export const FooterNav = styled.nav`
  display: flex;
  flex-wrap: wrap;
  gap: 12px 28px;
  align-content: start;
  & a { min-height: 44px; display: inline-flex; align-items: center; color: var(--footer-muted); font-size: 14px; text-decoration: none; transition: color 180ms ease; }
  & a:hover { color: #fff; }
`;

export const FooterBottom = styled.div`
  ${containerStyles}
  padding-block: 20px;
  border-top: 1px solid rgb(255 255 255 / 0.14);
  font-size: 13px;
  color: var(--footer-muted);
`;
