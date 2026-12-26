import type { ReactNode } from "react";
import { Art } from "./art";

/** One focused step of logging in or registering. */
export function AuthPage({ title, intro, children, footer }: { title: string; intro?: ReactNode; children?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-md items-center gap-16 py-6 sm:py-12 lg:max-w-none lg:grid-cols-2">
      <Art name="leaves" className="mx-auto hidden w-full max-w-md lg:block" />
      <div className="w-full max-w-md">
      <h1 className="headline text-4xl sm:text-6xl">{title}</h1>
      {intro && <p className="mt-3 text-muted">{intro}</p>}
      {children && <div className="mt-8 card p-5 sm:p-7">{children}</div>}
      {footer && <div className="mt-6 space-y-3 text-muted">{footer}</div>}
      </div>
    </div>
  );
}
