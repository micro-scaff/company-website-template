/**
 * 直读经过访问校验的站点媒体地址，避免优化服务缓存已撤销的图片。
 */
import Image from "next/image";

/**
 * 为图片设置尺寸、替代文字和可选移动构图。
 * @param props 公开或认证的图片路径及展示属性。
 * @returns 最终图片元素。
 */
export function SiteMedia({ src, mobileSrc, alt, className, priority = false }: {
  src: string;
  mobileSrc?: string;
  alt: string;
  className?: string;
  priority?: boolean;
}) {
  const image = <Image src={src} width={1200} height={720} unoptimized alt={alt} className={className}
    loading={priority ? "eager" : "lazy"} />;
  return mobileSrc ? <picture><source media="(max-width: 700px)" srcSet={mobileSrc} />{image}</picture> : image;
}
