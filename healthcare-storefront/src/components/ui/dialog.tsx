"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from "react";

type DialogProps = { open: boolean; onClose: () => void; title: string; children: ReactNode };

/** The browser keeps the keyboard inside, closes on Escape and gives the focus back. We only add the look. */
function Dialog({ open, onClose, title, children, className }: DialogProps & { className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current!;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  const onClick = ({ target }: MouseEvent) => {
    // A press beside the dialog, or on a link that leads away from it.
    if (target === dialog.current || (target as Element).closest("a")) onClose();
  };
  return (
    <dialog ref={dialog} data-motion-dialog aria-labelledby={id} onClose={onClose} onClick={onClick} className={`border border-line bg-surface p-0 text-left text-ink ${className}`}>
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3">
          <h2 id={id} className="headline text-2xl break-words">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-raised"><X aria-hidden className="size-5" /></button>
        </div>
        <div className="grow overflow-y-auto p-5">{open && children}</div>
      </div>
    </dialog>
  );
}

/** In the middle of the page. */
export const GlassModal = (props: DialogProps) => <Dialog {...props} className="m-auto max-h-[calc(100dvh-2rem)] w-[min(56rem,calc(100vw-2rem))] rounded-3xl" />;

/** At the right edge, as high as the window. */
export const GlassDrawer = (props: DialogProps) => <Dialog {...props} className="drawer my-0 mr-0 ml-auto h-dvh max-h-dvh w-[min(27rem,100vw)] max-w-none sm:rounded-l-3xl" />;
