"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, type ReactNode } from "react";

import { Icon } from "./Icon";

/** A centred dialog over a grey veil (Figma overlays: 24 px corners, header, body, grey footer). */
export function Modal({
  title,
  description,
  onClose,
  children,
  footer,
  width = 520,
}: {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    box.current?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="lw-rise flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-3xl bg-surface outline-none"
        style={{ maxWidth: width }}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#e7e5ed] px-4 pb-5 pt-5 sm:px-6 sm:pb-6 sm:pt-7">
          <div className="grid min-w-0 gap-2 sm:gap-3">
            <h2 className="text-xl font-semibold text-ink sm:text-2xl">{title}</h2>
            {description ? <p className="text-sm text-ink-2">{description}</p> : null}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="flex size-8 shrink-0 items-center justify-center rounded-full bg-canvas">
            <Icon name="close-circle" className="size-5 text-ink" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">{children}</div>
        {footer ? <div className="flex flex-wrap items-center gap-3 bg-canvas px-4 py-4 sm:px-6">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
