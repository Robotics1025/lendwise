"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { lastActivated } from "@/lib/focus-memory";

import { Icon } from "../Icon";

export interface ApplyFrame {
  setStep: (step: 1 | 2 | 3) => void;
  setDirty: (dirty: boolean) => void;
}

/** Present only inside the overlay: the wizard reports its step and unsaved answers to it. */
export const ApplyFrameContext = createContext<ApplyFrame | null>(null);

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

/**
 * The apply wizard as a dialog over the dimmed dashboard (intercepted /apply route). Centred card
 * on larger screens, a full-height sheet that slides up on phones. Focus is trapped inside, the
 * page behind does not scroll, Esc and the close button go back, and focus returns to whatever
 * opened it. If the borrower has typed anything, closing asks first.
 */
export function ApplyOverlay({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const titleId = useId();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const dirtyRef = useRef(false);
  const [confirming, setConfirming] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);

  const frame = useMemo<ApplyFrame>(
    () => ({
      setStep,
      setDirty: (dirty) => {
        dirtyRef.current = dirty;
      },
    }),
    [],
  );

  const close = useCallback(() => {
    // Leave every ?step= entry the wizard pushed, then the /apply entry itself.
    const depth = Number((window.history.state as { lwApplyDepth?: number } | null)?.lwApplyDepth ?? 0);
    if (depth > 0) window.history.go(-(depth + 1));
    else router.back();
  }, [router]);

  const requestClose = useCallback(() => {
    if (dirtyRef.current) setConfirming(true);
    else close();
  }, [close]);

  // Return focus to the opener; lock the page behind.
  useEffect(() => {
    const active = document.activeElement;
    const opener =
      active instanceof HTMLElement && active !== document.body && !panelRef.current?.contains(active)
        ? active
        : lastActivated();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    const frameScroller = document.querySelector<HTMLElement>("[data-portal-scroll]");
    const frameOverflow = frameScroller?.style.overflow ?? "";
    if (frameScroller) frameScroller.style.overflow = "hidden";
    // The wizard focuses its own fields; start on the dialog so screen readers announce it.
    panelRef.current?.focus();
    const raf = requestAnimationFrame(() => {
      if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
    });
    return () => {
      cancelAnimationFrame(raf);
      document.body.style.overflow = overflow;
      if (frameScroller) frameScroller.style.overflow = frameOverflow;
      // The page underneath may re-render after the route changes back; wait a frame.
      if (opener) requestAnimationFrame(() => opener.isConnected && opener.focus());
    };
  }, []);

  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  // Keyboard handling lives on the document so it works wherever focus is (after a route change
  // the browser may leave focus on <body>): Esc closes, Tab cycles inside the dialog.
  const confirmingRef = useRef(confirming);
  confirmingRef.current = confirming;
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const panel = panelRef.current;
      if (!panel) return;
      if (event.key === "Escape") {
        event.preventDefault();
        if (confirmingRef.current) setConfirming(false);
        else requestClose();
        return;
      }
      if (event.key !== "Tab") return;
      const scope = (panel.querySelector<HTMLElement>('[role="alertdialog"]') ?? panel) as HTMLElement;
      const items = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => el.getClientRects().length > 0,
      );
      if (items.length === 0) return;
      const first = items[0]!;
      const last = items[items.length - 1]!;
      const active = document.activeElement;
      if (!scope.contains(active) || active === scope) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [requestClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" data-testid="apply-overlay">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-brand-navy/60 backdrop-blur-[2px] motion-safe:animate-[lw-fade_200ms_ease-out]"
        onClick={requestClose}
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative flex h-dvh w-full flex-col overflow-hidden bg-surface text-text shadow-3 outline-none motion-safe:animate-[lw-sheet-up_280ms_cubic-bezier(0.2,0.8,0.2,1)] sm:h-auto sm:max-h-[min(92dvh,960px)] sm:max-w-[720px] sm:rounded-card sm:motion-safe:animate-[lw-pop_200ms_ease-out]"
      >
        <header className="flex items-start gap-3 border-b border-line px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 sm:pt-4">
          <div className="min-w-0 flex-1">
            <p id={titleId} className="text-base font-bold">
              Apply for a loan
            </p>
            <CompactSteps step={step} />
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-raised hover:text-text"
          >
            <Icon name="circle-x" size={24} />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6">
          <ApplyFrameContext.Provider value={frame}>{children}</ApplyFrameContext.Provider>
        </div>

        {confirming ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-brand-navy/50 p-4">
            <div
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={`${titleId}-discard`}
              aria-describedby={`${titleId}-discard-body`}
              className="w-full max-w-sm rounded-card border border-line bg-surface p-5 shadow-3"
            >
              <h2 id={`${titleId}-discard`} className="text-lg font-bold">
                Discard your application?
              </h2>
              <p id={`${titleId}-discard-body`} className="mt-2 text-sm text-text-muted">
                What you&apos;ve entered so far will be lost. Nothing has been sent.
              </p>
              <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button type="button" className="btn btn-outline" onClick={close}>
                  Discard
                </button>
                <button ref={keepRef} type="button" className="btn-primary" onClick={() => setConfirming(false)}>
                  Keep editing
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function CompactSteps({ step }: { step: 1 | 2 | 3 }) {
  const titles = { 1: "Your loan", 2: "About you", 3: "Review and submit" } as const;
  return (
    <div className="mt-1">
      <p className="text-xs font-semibold text-brand-green-text">
        Step {step} of 3 · {titles[step]}
      </p>
      <ol className="mt-1.5 flex max-w-48 gap-1.5" aria-hidden="true">
        {([1, 2, 3] as const).map((n) => (
          <li key={n} className={`h-1 flex-1 rounded-full ${n <= step ? "bg-brand-mint" : "bg-line"}`} />
        ))}
      </ol>
    </div>
  );
}
