"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useFormResult } from "../ui/action-form";
import type { PickerImage } from "../ui/image-picker";
import { LivePreview } from "./live-preview";

export type EditorTab = "content" | "seo" | "versions";
const NAMES: Record<EditorTab, string> = { content: "Content", seo: "Search engines (SEO)", versions: "Versions and address" };
const SEO_FIELDS = new Set(["seoTitle", "seoDescription", "seoImageId", "canonical", "noindex", "schemaMarkup"]);

/** What is in the form now, whether or not it is saved. */
export type Typed = { form: FormData; changed: boolean };
type EditorValue = {
  tab: EditorTab;
  open: (tab: EditorTab, options?: { focusError: boolean }) => void;
  typed: Typed | null;
  setTyped: (typed: Typed) => void;
  setProblems: (tabs: EditorTab[]) => void;
  images: PickerImage[];
  addImages: (images: PickerImage[]) => void;
  mayUpload: boolean;
};
const EditorContext = createContext<EditorValue | null>(null);

export function useEditor(): EditorValue {
  const value = useContext(EditorContext);
  if (!value) throw new Error("This part works only inside PageEditor");
  return value;
}

const LEAVE = "Your changes are not saved. Leave this page?";

/** Asks before unsaved work is lost: when the tab closes, and when a link of the admin panel is followed. */
function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a") : null;
      if (!link || link.target === "_blank" || event.ctrlKey || event.metaKey || event.shiftKey || link.getAttribute("href")?.startsWith("#")) return;
      if (window.confirm(LEAVE)) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active]);
}

type PageEditorProps = { pageId: string; images: PickerImage[]; mayUpload: boolean; children: ReactNode };

/** The editor of one page: tabs on the left, the live preview on the right. Both forms and panels are given by the page. */
export function PageEditor({ pageId, images: library, mayUpload, children }: PageEditorProps) {
  const [tab, setTab] = useState<EditorTab>("content");
  const [typed, setTyped] = useState<Typed | null>(null);
  const [problems, setProblems] = useState<EditorTab[]>([]);
  const [added, setAdded] = useState<PickerImage[]>([]);
  const focusError = useRef(false);
  const frame = useRef<HTMLDivElement>(null);
  const changed = typed?.changed ?? false;
  useLeaveWarning(changed);

  const open = useCallback((next: EditorTab, options?: { focusError: boolean }) => {
    focusError.current = options?.focusError ?? false;
    setTab(next);
  }, []);
  // Only now is the box with the error visible, so only now can it take the keyboard.
  useEffect(() => {
    if (focusError.current) frame.current?.querySelector<HTMLElement>(`#panel-${tab} [aria-invalid=true]`)?.focus();
    focusError.current = false;
  }, [tab]);
  const addImages = useCallback((more: PickerImage[]) => setAdded((all) => [...more.filter(({ id }) => !all.some((image) => image.id === id)), ...all]), []);
  const images = useMemo(() => [...new Map([...added, ...library].map((image) => [image.id, image])).values()], [added, library]);
  const value = useMemo(() => ({ tab, open, typed, setTyped, setProblems, images, addImages, mayUpload }), [tab, open, typed, images, addImages, mayUpload]);

  const names = Object.keys(NAMES) as EditorTab[];
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const next = names[(names.indexOf(tab) + step + names.length) % names.length]!;
    open(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <EditorContext value={value}>
      <div ref={frame} className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <div className="min-w-0 max-w-4xl flex-1 space-y-5 rounded-2xl border border-line bg-surface p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Parts of this page" onKeyDown={onKeyDown} className="flex flex-wrap gap-2">
              {names.map((name) => (
                <button
                  key={name} id={`tab-${name}`} type="button" role="tab" aria-selected={name === tab} aria-controls={`panel-${name}`} tabIndex={name === tab ? 0 : -1} onClick={() => open(name)}
                  className={`min-h-11 rounded-xl px-4 font-semibold ${name === tab ? "bg-accent text-on-accent" : "hover:bg-raised"}`}
                >
                  {NAMES[name]}{problems.includes(name) && " (check)"}
                </button>
              ))}
            </div>
            <p role="status" className="text-sm font-semibold text-warning">{changed && "Not saved yet"}</p>
          </div>
          {children}
        </div>
        <LivePreview pageId={pageId} typed={typed} />
      </div>
    </EditorContext>
  );
}

/** One tab. The others stay in the page, so nothing that was typed is lost. */
export function TabPanel({ name, children }: { name: EditorTab; children: ReactNode }) {
  const { tab, open } = useEditor();
  // The browser refuses to send a form with an empty required box. If that box is in a hidden tab, it could not even say so.
  const showBox = () => tab !== name && flushSync(() => open(name));
  return <div id={`panel-${name}`} role="tabpanel" aria-labelledby={`tab-${name}`} hidden={tab !== name} onInvalidCapture={showBox} className="space-y-5">{children}</div>;
}
/** The form belongs to two tabs. With the third, its button would be out of place. */
export function FormArea({ children }: { children: ReactNode }) {
  return <div hidden={useEditor().tab === "versions"}>{children}</div>;
}

const textOf = (form: FormData) => JSON.stringify([...form].filter(([name]) => !name.startsWith("$")));

/** Follows the form around it: what is typed, whether it differs from what is saved, and which tab has an error. */
export function FormWatch() {
  const { setTyped, setProblems, open, tab } = useEditor();
  const result = useFormResult();
  const marker = useRef<HTMLSpanElement>(null);
  const current = useRef(tab);
  useEffect(() => {
    current.current = tab;
  }, [tab]);

  useEffect(() => {
    const form = marker.current!.closest("form")!;
    const read = () => new FormData(form);
    const saved = textOf(read());
    let last = saved;
    let timer: ReturnType<typeof setTimeout>;
    setTyped({ form: read(), changed: false });
    const look = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const now = read();
        const text = textOf(now);
        if (text === last) return;
        last = text;
        setTyped({ form: now, changed: text !== saved });
      }, 350);
    };
    // Sections and pictures are kept in hidden boxes, which change without an input event.
    const observer = new MutationObserver(look);
    observer.observe(form, { subtree: true, childList: true, attributes: true, attributeFilter: ["value"] });
    form.addEventListener("input", look);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
      form.removeEventListener("input", look);
    };
  }, [setTyped]);

  useEffect(() => {
    const paths = Object.keys(result.fields ?? {}).filter((path) => path !== "twoFactorCode");
    const tabs = [...new Set(paths.map((path): EditorTab => (SEO_FIELDS.has(path) ? "seo" : "content")))];
    setProblems(tabs);
    if (tabs[0] && !tabs.includes(current.current)) open(tabs[0], { focusError: true });
  }, [result, setProblems, open]);
  return <span ref={marker} hidden />;
}
