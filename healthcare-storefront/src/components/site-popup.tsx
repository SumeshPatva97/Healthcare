"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { components } from "@/lib/api/schema";

const KEY = "healtheasy-popup-closed";
const CHANGED = "healtheasy-popup";
const subscribe = (update: () => void) => {
  window.addEventListener(CHANGED, update);
  return () => window.removeEventListener(CHANGED, update);
};

/** Also covers browsers that block storage. The notice then stays closed until the page is loaded again. */
let closedHere: string | null = null;
function readClosed(): string | null {
  try {
    return closedHere ?? localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** A message in the corner. It never covers the page or takes the keyboard, and stays closed once closed. */
export function SitePopup({ popup }: { popup: components["schemas"]["StorePopup"] }) {
  const closed = useSyncExternalStore(subscribe, readClosed, () => popup.id);
  if (closed === popup.id) return null;
  const close = () => {
    closedHere = popup.id;
    try {
      localStorage.setItem(KEY, popup.id);
    } catch {
      // Remembered above.
    }
    window.dispatchEvent(new Event(CHANGED));
  };
  return (
    <aside aria-label="Notice" data-notice className="print:hidden fixed inset-x-4 bottom-4 z-40 max-h-[calc(100dvh-2rem)] space-y-3 overflow-y-auto rounded-2xl border border-control bg-surface p-5 shadow-lg sm:left-auto sm:w-96">
      <div className="flex items-start justify-between gap-3">
        <p className="pt-2 text-lg font-bold">{popup.title}</p>
        <button type="button" onClick={close} aria-label="Close notice" className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-raised"><X aria-hidden className="size-5" /></button>
      </div>
      <p className="whitespace-pre-line">{popup.text}</p>
      {popup.linkLabel && popup.href && <Link href={popup.href} className="inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover">{popup.linkLabel}</Link>}
    </aside>
  );
}
