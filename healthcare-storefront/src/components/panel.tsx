import { useId, type ReactNode } from "react";

/** A titled section on a solid surface. */
export function Panel({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-2xl border border-line bg-surface p-5 sm:p-7">
      <h2 id={id} className="text-xl font-bold break-words">{title}</h2>
      {intro && <p className="mt-1.5 text-muted">{intro}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}
