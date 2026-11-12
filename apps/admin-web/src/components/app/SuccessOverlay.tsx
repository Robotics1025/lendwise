"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

/**
 * A celebratory confirmation for the big moments (a loan approved, money sent, a product
 * published). Small results use a toast (`notify`); this overlay is for actions that change what
 * happens to a customer or to everyone's work. Call `celebrate()` from anywhere; the one
 * <SuccessOverlayHost /> in the root layout shows it.
 */
export interface Celebration {
  title: string;
  description?: string;
  /** The obvious next step, as a link. */
  action?: { label: string; href: string };
}

let current: (Celebration & { id: number }) | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function celebrate(celebration: Celebration) {
  current = { ...celebration, id: nextId++ };
  emit();
}

function dismiss() {
  current = null;
  emit();
}

/** Test hook: forget any open celebration. */
export function resetCelebrations() {
  current = null;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function SuccessOverlayHost() {
  const shown = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
  return (
    <Dialog open={shown !== null} onOpenChange={(open) => !open && dismiss()}>
      {shown ? (
        <DialogContent key={shown.id} showCloseButton={false} className="max-w-sm gap-0 overflow-hidden p-0 text-center">
          <div className="lw-celebrate relative flex flex-col items-center bg-gradient-to-b from-[var(--brand-deep)] to-[var(--brand-deep-2)] px-6 pt-8 pb-7 text-white">
            <span aria-hidden className="lw-celebrate-ring absolute top-8 size-20 rounded-full border-2 border-white/40" />
            <svg data-testid="success-check" aria-hidden viewBox="0 0 52 52" className="lw-celebrate-badge relative size-20">
              <circle cx="26" cy="26" r="25" fill="#22D172" />
              <path className="lw-celebrate-tick" d="M15 27 l7 7 l15 -16" fill="none" stroke="#07213C" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            {[...Array(10).keys()].map((i) => (
              <span key={i} aria-hidden className="lw-confetti" style={{ "--i": i } as React.CSSProperties} />
            ))}
          </div>
          <div className="space-y-2 px-6 pt-5 pb-6">
            <DialogTitle className="text-xl font-semibold text-foreground">{shown.title}</DialogTitle>
            {shown.description ? <DialogDescription className="text-muted-foreground">{shown.description}</DialogDescription> : <DialogDescription className="sr-only">Done</DialogDescription>}
            <div className="flex flex-col gap-2 pt-3 sm:flex-row-reverse sm:justify-center">
              {shown.action ? (
                <Button asChild className="sm:min-w-32">
                  <Link href={shown.action.href} onClick={dismiss}>
                    {shown.action.label}
                  </Link>
                </Button>
              ) : null}
              <Button variant={shown.action ? "outline" : "default"} className="sm:min-w-32" onClick={dismiss} autoFocus>
                Done
              </Button>
            </div>
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
