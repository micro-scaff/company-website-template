"use client";

/**
 * 手动切换多张首页 Banner，保留首张的服务端 HTML。
 */
import { useState } from "react";
import { SiteMedia } from "./site-media";
import { TextLink } from "./shared.styles";

type Banner = { id: string; title?: string; body?: string; src?: string; mobileSrc?: string; href?: string; linkLabel?: string };

/**
 * 展示当前 Banner，多张时提供上一张和下一张按钮。
 * @param props 有序的 Banner 数据和已翻译的控件标签。
 * @returns 首页 Banner 区域。
 */
export function BannerDeck({ items, previous, next }: { items: Banner[]; previous: string; next: string }) {
  const [current, setCurrent] = useState(0);
  const item = items[current % items.length];
  if (!item) return null;
  return <section className="website-banner website-wide">
    <div className="website-banner-copy" aria-live="polite">
      {item.title && <h2>{item.title}</h2>}
      {item.body && <p>{item.body}</p>}
      {item.href && item.linkLabel && <TextLink href={item.href}>{item.linkLabel}</TextLink>}
      {items.length > 1 && <div className="website-banner-controls">
        <button type="button" aria-label={previous} onClick={() => setCurrent((index) => (index + items.length - 1) % items.length)}>‹</button>
        <span aria-hidden="true">{current + 1} / {items.length}</span>
        <button type="button" aria-label={next} onClick={() => setCurrent((index) => (index + 1) % items.length)}>›</button>
      </div>}
    </div>
    {item.src && <SiteMedia src={item.src} mobileSrc={item.mobileSrc} alt="" className="website-banner-image" priority={current === 0} />}
  </section>;
}
