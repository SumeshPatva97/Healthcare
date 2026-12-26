"use client";

import { LEVELS, setChoice, type QualityChoice } from "@/lib/quality";
import { useChoice } from "@/lib/use-quality";

const LABELS: Record<QualityChoice, string> = { auto: "Automatic", high: "Full", balanced: "Balanced", low: "Light", static: "Still pictures" };

/** Lets visitors decide how much 3D they want. It works at once, without a button. */
export function QualityChoiceField() {
  const choice = useChoice();
  return (
    <label className="flex flex-wrap items-center gap-3">
      <span>3D effects</span>
      <select value={choice} onChange={({ target }) => setChoice(target.value as QualityChoice)} className="min-h-11 rounded-full border border-control bg-surface px-4 text-ink">
        {(["auto", ...LEVELS.toReversed()] as QualityChoice[]).map((level) => <option key={level} value={level}>{LABELS[level]}</option>)}
      </select>
    </label>
  );
}
