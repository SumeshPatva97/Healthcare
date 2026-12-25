import type { components } from "@/lib/api/schema";

type ProductImageProps = { image: components["schemas"]["Image"]; priority?: boolean; alt?: string; className?: string };

/** A square product picture. The first one on a page is loaded at once, because it is usually the largest thing people wait for. */
export function ProductImage({ image, priority = false, alt = image.alt, className = "" }: ProductImageProps) {
  // The media service already delivers images in the right size.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={image.url} alt={alt} width={image.width} height={image.height} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} className={`aspect-square w-full object-contain ${className}`} />;
}
