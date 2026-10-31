"use client";

import type { MouseEvent, ReactNode } from "react";

/** Native <details> menu sheet; this island only closes it after a link is followed. */
export function MobileMenu({ children }: { children: ReactNode }) {
  function closeOnLink(event: MouseEvent<HTMLDetailsElement>) {
    if ((event.target as HTMLElement).closest("a")) event.currentTarget.open = false;
  }
  return (
    <details className="mobile-menu lg:hidden" onClick={closeOnLink}>
      <summary className="fw-nav-link inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-[22px] border border-[var(--fw-green)] px-3 font-medium sm:px-4">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        Menu
      </summary>
      <div className="on-dark absolute inset-x-0 top-full mt-2 rounded-[24px] bg-brand-navy px-4 pb-6 pt-2 shadow-3">
        {children}
      </div>
    </details>
  );
}
