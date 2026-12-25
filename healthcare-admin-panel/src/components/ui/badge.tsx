import type { ReactNode } from "react";

const tones = {
  neutral: "text-muted",
  herbal: "text-herbal",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
};

export type Tone = keyof typeof tones;

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center rounded-full border border-current bg-surface px-2.5 py-0.5 text-sm font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}
