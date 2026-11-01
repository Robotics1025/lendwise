/**
 * A small toast store: short messages after an action finishes (signed in, code sent, something
 * failed). The <Toaster /> in the root layout shows them, so they survive client navigation.
 * Toasts add to the inline messages on each form; they never replace them, because an inline
 * message stays next to the field for anyone who missed the toast.
 */
export type ToastKind = "success" | "error" | "info";
export type Toast = { id: number; kind: ToastKind; title: string; description?: string };

/** How long a toast stays before it goes on its own. Errors stay longer, to be read. */
export const TOAST_DURATION_MS: Record<ToastKind, number> = { success: 4000, info: 4000, error: 6500 };
const MAX_TOASTS = 3;

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function push(kind: ToastKind, title: string, description?: string): number {
  const id = nextId++;
  toasts = [...toasts, { id, kind, title, description }].slice(-MAX_TOASTS);
  emit();
  return id;
}

export function dismissToast(id: number) {
  const before = toasts.length;
  toasts = toasts.filter((t) => t.id !== id);
  if (toasts.length !== before) emit();
}

export function subscribeToasts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getToasts = () => toasts;
const EMPTY: Toast[] = [];
export const getServerToasts = () => EMPTY;

export const toast = {
  success: (title: string, description?: string) => push("success", title, description),
  error: (title: string, description?: string) => push("error", title, description),
  info: (title: string, description?: string) => push("info", title, description),
};
