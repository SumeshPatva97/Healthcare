import type { ReactNode } from "react";

/** One focused step of logging in or registering. */
export function AuthPage({ title, intro, children, footer }: { title: string; intro?: ReactNode; children?: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-6 sm:py-12">
      <h1 className="text-3xl font-extrabold tracking-tight">{title}</h1>
      {intro && <p className="mt-3 text-muted">{intro}</p>}
      {children && <div className="mt-8 rounded-2xl border border-line bg-surface p-5 sm:p-7">{children}</div>}
      {footer && <div className="mt-6 space-y-3 text-muted">{footer}</div>}
    </div>
  );
}
