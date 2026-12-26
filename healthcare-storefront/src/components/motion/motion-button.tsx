"use client";

import { Pause, Play } from "lucide-react";
import { setMoving } from "@/lib/quality";
import { useMoving, useQuality } from "@/lib/use-quality";

/** Stops everything that moves by itself. Only shown when something does. */
export function MotionButton() {
  const moving = useMoving();
  const quality = useQuality();
  if (quality === "static") return null;
  const Icon = moving ? Pause : Play;
  return (
    <button type="button" onClick={() => setMoving(!moving)} className="glass inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold">
      <Icon aria-hidden className="size-4" />
      {moving ? "Pause motion" : "Play motion"}
    </button>
  );
}
