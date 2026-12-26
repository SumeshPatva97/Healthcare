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

/** A message in the corner. It never covers the page or takes the keyboard, and stays closed once closed. */
export function SitePopup({ popup }: { popup: components["schemas"]["StorePopup"] }) {
  const closed = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY), () => popup.id);
  if (closed === popup.id) return null;
  const close = () => {
    localStorage.setItem(KEY, popup.id);
    window.dispatchEvent(new Event(CHANGED));
  };
  return (
    <aside aria-label="Notice" className="print:hidden fixed inset-x-4 bottom-4 z-40 space-y-3 rounded-2xl border border-control bg-surface p-5 shadow-lg sm:left-auto sm:w-96">
      <div className="flex items-start justify-between gap-3">
        <p className="pt-2 text-lg font-bold">{popup.title}</p>
        <button type="button" onClick={close} aria-label="Close notice" className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-raised"><X aria-hidden className="size-5" /></button>
      </div>
      <p className="whitespace-pre-line">{popup.text}</p>
      {popup.linkLabel && popup.href && <Link href={popup.href} className="inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover">{popup.linkLabel}</Link>}
    </aside>
  );
}
