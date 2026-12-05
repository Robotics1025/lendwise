"use client";

import { createPortal } from "react-dom";
import { useEffect, type ReactNode } from "react";

import { Icon } from "./Icon";

/** Figma "… / Details drawer overlay": a 480 px white panel floating 16 px from the right edge. */
export function Drawer({ title, subtitle, onClose, children, footer }: { title: string; subtitle?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 bg-black/35" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="absolute inset-y-4 right-4 flex w-[480px] max-w-[calc(100vw-2rem)] animate-[lw-rise_300ms_ease-out] flex-col rounded-3xl bg-surface"
      >
        <div className="mx-6 flex items-start justify-between gap-4 border-b border-[#e7e5ed] pb-5 pt-7">
          <div className="grid gap-2">
            <h2 className="text-[28px] font-semibold leading-tight text-ink">{title}</h2>
            {subtitle ? <p className="text-xs text-ink-2">{subtitle}</p> : null}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-9 items-center justify-center rounded-full bg-canvas">
            <Icon name="close-circle" className="size-5 text-ink" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer ? <div className="px-6 pb-6">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
