import styled from "styled-components";

// 色块与尺寸均为有限变体；不透传业务属性，不依赖客户端运行时决定布局。
export const SectionBlock = styled.section`
  position: relative;
  isolation: isolate;
  min-height: 240px;
  padding: 40px;
  border: 1px solid rgb(148 163 184 / 0.22);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 24px;
  scroll-margin-top: 24px;
  transition: border-color 180ms ease, box-shadow 180ms ease, transform 180ms ease;

  &::before {
    content: "";
    position: absolute;
    z-index: -1;
    width: 180px;
    aspect-ratio: 1;
    right: -56px;
    top: -72px;
    border-radius: 50%;
    background: rgb(255 255 255 / 0.42);
  }
  &:hover { transform: translateY(-3px); border-color: rgb(3 105 161 / 0.25); box-shadow: var(--shadow-md); }

  & h2 { margin: 0; max-width: 18ch; font-size: clamp(22px, 2.2vw, 30px); line-height: 1.22; font-weight: 700; letter-spacing: -0.025em; overflow-wrap: anywhere; text-wrap: balance; }
  &[data-wide="true"] { grid-column: 1 / -1; }
  &[data-hero="true"] { min-height: 400px; padding: clamp(36px, 6vw, 72px); border-radius: var(--radius-lg); color: #fff; background: linear-gradient(125deg, #0f172a 0%, #0c4a6e 62%, #0369a1 100%); box-shadow: var(--shadow-md); }
  &[data-hero="true"]::before { width: 420px; right: -100px; top: -210px; background: rgb(56 189 248 / 0.18); box-shadow: -240px 250px 0 rgb(255 255 255 / 0.05); }
  &[data-hero="true"] h2 { max-width: 13ch; font-size: clamp(38px, 6vw, 68px); line-height: 1.05; letter-spacing: -0.045em; }
  &[data-tone="blue"] { background: linear-gradient(145deg, #e0f2fe, #f8fafc); }
  &[data-tone="green"] { background: linear-gradient(145deg, #dcfce7, #f0fdf4); }
  &[data-tone="purple"] { background: linear-gradient(145deg, #ede9fe, #faf5ff); }
  &[data-tone="peach"] { background: linear-gradient(145deg, #ffedd5, #fff7ed); }
  &[data-tone="yellow"] { background: linear-gradient(145deg, #fef9c3, #fffbeb); }
  &[data-tone="teal"] { background: linear-gradient(145deg, #ccfbf1, #f0fdfa); }
  &[data-tone="pink"] { background: linear-gradient(145deg, #fce7f3, #fdf2f8); }
  &[data-tone="gray"] { background: linear-gradient(145deg, #e2e8f0, #f8fafc); }

  @media (max-width: 800px) {
    min-height: 180px;
    padding: 28px;
    &[data-hero="true"] { min-height: 340px; padding: 32px 28px; }
  }
`;
