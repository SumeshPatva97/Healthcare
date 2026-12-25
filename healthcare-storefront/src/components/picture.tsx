type PictureProps = { image: { url: string; alt: string; width: number; height: number }; className?: string; priority?: boolean };

/** Images come from the media service, which already delivers them in the right size. */
export function Picture({ image, className = "", priority = false }: PictureProps) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={image.url} alt={image.alt} width={image.width} height={image.height} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} className={`h-auto max-w-full rounded-2xl ${className}`} />;
}
