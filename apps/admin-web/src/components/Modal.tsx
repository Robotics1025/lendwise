"use client";

import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type ModalVariant = "dialog" | "drawer" | "viewer";

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  /** Visually hide the title (it still names the dialog). */
  hideTitle?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  variant?: ModalVariant;
  /** Element to focus when the dialog opens; defaults to the first focusable element. */
  initialFocus?: RefObject<HTMLElement | null>;
  size?: "md" | "lg";
  /** Extra keyboard shortcuts while open (e.g. zoom keys in the image viewer). */
  onKeyDown?: (event: KeyboardEvent) => void;
  /** Extra controls in the header (viewer toolbar). */
  headerExtra?: ReactNode;
}

/**
 * Accessible modal: focus moves in and is trapped, Esc closes, focus returns to the opener, and the
 * page behind does not scroll. Used for confirmations, forms, the phone nav drawer and the image viewer.
 */
export function Modal({ open, onClose, title, hideTitle, children, footer, variant = "dialog", initialFocus, size = "md", onKeyDown, headerExtra }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const onKeyRef = useRef(onKeyDown);
  useEffect(() => {
    onCloseRef.current = onClose;
    onKeyRef.current = onKeyDown;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const target = initialFocus?.current ?? panel?.querySelector<HTMLElement>(FOCUSABLE) ?? panel;
    target?.focus();

    function handle(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      onKeyRef.current?.(event);
      if (event.key !== "Tab" || !panelRef.current) return;
      const nodes = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !panelRef.current.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !panelRef.current.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handle);
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handle);
      document.body.style.overflow = overflow;
      opener?.focus?.();
    };
    // initialFocus is a ref read once on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const placement =
    variant === "drawer" ? "items-stretch justify-start" : variant === "viewer" ? "items-stretch p-0 sm:p-4" : "items-end justify-center sm:items-center sm:p-4";
  const panelClass =
    variant === "drawer"
      ? "on-dark flex h-full w-[min(20rem,86vw)] flex-col bg-shell text-white shadow-3 motion-safe:animate-[lw-slide-in_200ms_ease-out]"
      : variant === "viewer"
        ? "on-dark flex h-full w-full flex-col bg-[#050e18] text-white sm:rounded-card"
        : `flex max-h-[92dvh] w-full ${size === "lg" ? "sm:max-w-2xl" : "sm:max-w-lg"} flex-col rounded-t-card bg-surface text-text shadow-3 sm:rounded-card motion-safe:animate-[lw-pop_160ms_ease-out]`;

  return (
    <div className={`fixed inset-0 z-50 flex bg-brand-navy/60 motion-safe:animate-[lw-fade_150ms_ease-out] ${placement}`}>
      {/* Clicking the backdrop closes, like Esc. */}
      <div aria-hidden="true" className="absolute inset-0" onClick={onClose} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`relative outline-none ${panelClass}`}>
        <div className={`flex flex-wrap items-center gap-3 px-5 py-3 ${variant === "dialog" ? "border-b border-line py-4" : ""}`}>
          <h2 id={titleId} className={hideTitle ? "sr-only" : "mr-auto text-lg font-semibold"}>
            {title}
          </h2>
          {headerExtra}
          {variant !== "dialog" ? (
            <button type="button" onClick={onClose} aria-label="Close" className="ml-auto inline-flex size-11 items-center justify-center rounded-full hover:bg-white/10">
              <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          ) : null}
        </div>
        {/* The viewer and drawer scroll: tabIndex lets keyboard users scroll them too. */}
        <div tabIndex={variant === "dialog" ? undefined : 0} className={variant === "dialog" ? "overflow-y-auto px-5 py-4 text-sm" : "min-h-0 flex-1 overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-brand-mint"}>
          {children}
        </div>
        {footer ? <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:flex-row sm:justify-end">{footer}</div> : null}
      </div>
    </div>
  );
}
