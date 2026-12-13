import styled from "styled-components";

export const Heading = styled.div`margin-bottom: 48px;`;

export const Breadcrumbs = styled.nav`
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 28px;
  font-size: 14px;
  color: var(--muted);
  & a { text-underline-offset: 4px; transition: color 180ms ease; }
  & a:hover { color: var(--accent-strong); }
`;

export const ModuleGrid = styled.div`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
  @media (max-width: 800px) {
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
  }
`;
