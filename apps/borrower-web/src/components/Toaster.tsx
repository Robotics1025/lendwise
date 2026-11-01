"use client";

import { useEffect, useSyncExternalStore } from "react";

import { dismissToast, getServerToasts, getToasts, subscribeToasts, TOAST_DURATION_MS, type Toast } from "@/lib/toast";

import { Icon } from "./Icon";

const ICON = { success: "circle-check", error: "circle-alert", info: "info" } as const;

/**
 * Shows the toasts from lib/toast. Top centre on phones, bottom right on larger screens. The
 * region is polite: screen readers hear each toast without losing their place, and focus never
 * moves to it.
 */
export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts, getServerToasts);
  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      role="region"
      className="pointer-events-none fixed inset-x-0 top-3 z-[1000] flex flex-col items-center gap-2 px-4 sm:top-auto sm:right-5 sm:bottom-5 sm:left-auto sm:items-end sm:px-0"
    >
      {toasts.map((t) => (
        <ToastCard key={t.id} toast={t} />
      ))}
    </div>
  );
}

function ToastCard({ toast }: { toast: Toast }) {
  useEffect(() => {
    const timer = setTimeout(() => dismissToast(toast.id), TOAST_DURATION_MS[toast.kind]);
    return () => clearTimeout(timer);
  }, [toast.id, toast.kind]);

  return (
    <div data-testid="toast" data-kind={toast.kind} className="lw-toast">
      <span className={`lw-toast-icon lw-toast-${toast.kind}`}>
        <Icon name={ICON[toast.kind]} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-5 font-semibold">{toast.title}</p>
        {toast.description ? <p className="mt-0.5 text-[13px] leading-5 text-[var(--toast-muted)]">{toast.description}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => dismissToast(toast.id)}
        aria-label="Dismiss notification"
        className="-m-1.5 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--toast-muted)] hover:bg-black/5 dark:hover:bg-white/10"
      >
        <Icon name="x" size={16} />
      </button>
    </div>
  );
}
