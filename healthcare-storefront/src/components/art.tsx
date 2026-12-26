import { artPicture, type ArtName } from "@/lib/art";

/** One of our own still pictures. It only decorates. */
export function Art({ name, className = "" }: { name: ArtName; className?: string }) {
  const { url, ...size } = artPicture(name);
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...size} src={url} alt="" loading="lazy" className={className} />;
}
