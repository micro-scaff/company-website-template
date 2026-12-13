/**
 * 定义官网复用的容器、主标题和文本链接样式。
 */
import styled, { css } from "styled-components";
import { Link } from "@/i18n/navigation";

// 复用 CSS 片段，不依赖 ThemeProvider；CSS 变量同时适用于服务端与客户端。
export const containerStyles = css`
  width: min(var(--content-width), calc(100% - 64px));
  margin-inline: auto;
  @media (max-width: 800px) { width: calc(100% - 40px); }
`;

export const textLinkStyles = css`
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  min-width: 56px;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
  color: var(--accent-strong);
  text-decoration: none;
  transition: color 180ms ease, transform 180ms ease;
  &::after { content: "→"; font-size: 18px; line-height: 1; transition: transform 180ms ease; }
  &:hover {
    color: var(--color-link-hover);
    &::after { transform: translateX(4px); }
  }
`;

export const PageTitle = styled.h1`
  margin: 0;
  max-width: 18ch;
  font-size: clamp(36px, 5vw, 64px);
  line-height: 1.08;
  font-weight: 750;
  letter-spacing: -0.04em;
  text-wrap: balance;
`;

// 保留 next-intl 的链接行为，不以原生 a 替代语言导航。
export const TextLink = styled(Link)`${textLinkStyles}`;
