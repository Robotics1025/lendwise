"use client";

/**
 * Remembers the control the borrower last activated, so a dialog opened by a route change (the
 * apply overlay) can hand focus back to it. By the time the intercepted route mounts, the link
 * that opened it is usually no longer document.activeElement.
 */
let last: HTMLElement | null = null;

export function rememberActivation(event: Event) {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>("a, button, summary") : null;
  if (target) last = target;
}

export function lastActivated(): HTMLElement | null {
  return last?.isConnected ? last : null;
}
