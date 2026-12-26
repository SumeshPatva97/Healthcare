import type { ComponentProps, ReactNode } from "react";

type Box = ComponentProps<"div">;

/** Text over a 3D scene or a picture. Truly see-through, so use it for small areas only. */
export const GlassFloatingPanel = ({ className = "", ...props }: Box) => <div className={`glass rounded-3xl p-6 sm:p-8 ${className}`} {...props} />;

/** The look of glass from colours and edges alone. Cheap enough for long lists. */
export const GlassCard = ({ className = "", ...props }: Box) => <div className={`card p-5 sm:p-6 ${className}`} {...props} />;

type GlassSectionProps = { id: string; eyebrow?: string; title: ReactNode; intro?: ReactNode; more?: ReactNode; children?: ReactNode; className?: string };

/** A section of a wide page, with its title. */
export function GlassSection({ id, eyebrow, title, intro, more, children, className = "" }: GlassSectionProps) {
  return (
    <section aria-labelledby={id} className={`wrap py-16 sm:py-24 ${className}`}>
      <div data-reveal className="mb-8 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 sm:mb-12">
        <div className="max-w-2xl space-y-3">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h2 id={id} className="headline text-4xl text-balance sm:text-6xl">{title}</h2>
          {intro && <p className="text-lg text-muted">{intro}</p>}
        </div>
        {more}
      </div>
      {children}
    </section>
  );
}
