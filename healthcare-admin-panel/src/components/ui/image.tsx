type Picture = { url: string; alt: string; width: number; height: number };

/** Images come from the media service, which already delivers them in the right size. */
export function Picture({ image, className = "" }: { image: Picture; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={image.url} alt={image.alt} width={image.width} height={image.height} loading="lazy" className={`rounded-lg border border-line bg-raised object-contain ${className}`} />;
}
