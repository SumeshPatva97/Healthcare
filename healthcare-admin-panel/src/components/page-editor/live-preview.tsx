"use client";

import { ExternalLink } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { previewDraft } from "@/app/(app)/content/actions";
import type { Typed } from "./editor";

const SIZES = [{ name: "Fit", width: 0 }, { name: "Computer", width: 1280 }, { name: "Tablet", width: 768 }, { name: "Phone", width: 390 }];
/** From this width there is room beside the form. */
const WIDE = "(min-width: 80rem)";
const watchWidth = (update: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", update);
  return () => query.removeEventListener("change", update);
};

const button = "min-h-11 rounded-xl border px-3 text-sm font-semibold";

/** Shows the page as visitors would see it, while it is being written. Nothing is saved or published by this. */
export function LivePreview({ pageId, typed }: { pageId: string; typed: Typed | null }) {
  const wide = useSyncExternalStore(watchWidth, () => window.matchMedia(WIDE).matches, () => false);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? wide;
  const [answer, setAnswer] = useState<Awaited<ReturnType<typeof previewDraft>>>({ incomplete: [] });
  const [size, setSize] = useState(SIZES[0]!);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const frame = useRef<HTMLIFrameElement>(null);
  const waiting = useRef<FormData>(null);
  const busy = useRef(false);

  const refresh = useCallback((url: string | undefined) => {
    if (url) frame.current?.contentWindow?.postMessage("healtheasy:refresh", new URL(url).origin);
  }, []);

  // One request at a time. What was typed in the meantime goes with the next one.
  const send = useCallback(async (form: FormData) => {
    waiting.current = form;
    if (busy.current) return;
    busy.current = true;
    try {
      while (waiting.current) {
        const next = waiting.current;
        waiting.current = null;
        const result = await previewDraft(pageId, next).catch(() => ({ incomplete: [], message: "The preview could not be loaded. Check your connection." }));
        setAnswer((before) => ({ url: before.url, ...result }));
        refresh("url" in result ? result.url : undefined);
      }
    } finally {
      busy.current = false;
    }
  }, [pageId, refresh]);

  useEffect(() => {
    if (open && typed) void send(typed.form);
  }, [open, typed, send]);

  // The page inside says when it is ready to listen. Anything typed until then is shown now.
  const { url } = answer;
  useEffect(() => {
    const onMessage = ({ source, data }: MessageEvent) => {
      if (source && source === frame.current?.contentWindow && data === "healtheasy:ready") refresh(url);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [url, refresh]);

  const measure = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setRoom({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  if (!open) return <button type="button" onClick={() => setChosen(true)} className={`${button} border-control bg-surface hover:bg-raised xl:sticky xl:top-4`}>Show live preview</button>;
  const width = size.width || room.width;
  const scale = width && room.width ? Math.min(1, room.width / width) : 1;
  return (
    <section aria-label="Live preview" className="min-w-0 flex-1 space-y-3 rounded-2xl border border-line bg-surface p-4 xl:sticky xl:top-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-bold">Live preview</h2>
        {SIZES.map((item) => <button key={item.name} type="button" aria-pressed={item === size} onClick={() => setSize(item)} className={`${button} ${item === size ? "border-accent bg-accent text-on-accent" : "border-control bg-surface hover:bg-raised"}`}>{item.name}</button>)}
        <button type="button" onClick={() => setChosen(false)} className={`${button} border-control bg-surface hover:bg-raised`}>Hide</button>
      </div>
      <p className="text-sm text-muted">Shows what you type, before it is saved. Links and forms do nothing here.{url && <> <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-accent-text underline">Open in a new tab<ExternalLink aria-hidden className="size-4" /></a></>}</p>
      {answer.message && <p className="text-danger">{answer.message}</p>}
      {answer.incomplete.length > 0 && <p className="text-sm text-warning">Not complete yet, so not shown: section {answer.incomplete.map((index) => index + 1).join(", ")}.</p>}
      <div ref={measure} className="relative h-[70dvh] overflow-hidden rounded-xl border border-line bg-bg">
        {url && room.width > 0 && (
          <iframe
            ref={frame} src={url} title="How the page will look" sandbox="allow-scripts allow-same-origin"
            className="absolute top-0 origin-top-left" style={{ width, height: room.height / scale, left: Math.max(0, (room.width - width * scale) / 2), transform: `scale(${scale})` }}
          />
        )}
      </div>
    </section>
  );
}
