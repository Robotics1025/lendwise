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
        className="absolute inset-y-2 right-2 flex w-[480px] max-w-[calc(100vw-1rem)] animate-[lw-rise_300ms_ease-out] flex-col rounded-3xl bg-surface sm:inset-y-4 sm:right-4 sm:max-w-[calc(100vw-2rem)]"
      >
        <div className="mx-4 flex items-start justify-between gap-4 border-b border-[#e7e5ed] pb-4 pt-5 sm:mx-6 sm:pb-5 sm:pt-7">
          <div className="grid min-w-0 gap-2">
            <h2 className="text-xl font-semibold leading-tight text-ink sm:text-[28px]">{title}</h2>
            {subtitle ? <p className="text-xs text-ink-2">{subtitle}</p> : null}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-9 shrink-0 items-center justify-center rounded-full bg-canvas">
            <Icon name="close-circle" className="size-5 text-ink" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
        {footer ? <div className="px-4 pb-4 sm:px-6 sm:pb-6">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
