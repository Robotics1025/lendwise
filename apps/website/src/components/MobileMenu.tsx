"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";

/** Native <details> menu sheet; closes on link click, Escape, or outside click. */
export function MobileMenu({ children }: { children: ReactNode }) {
  const detailsRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && detailsRef.current?.open) {
        detailsRef.current.open = false;
        detailsRef.current.querySelector("summary")?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      const el = detailsRef.current;
      if (el?.open && !el.contains(event.target as Node)) {
        el.open = false;
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  function closeOnLink(event: MouseEvent<HTMLDetailsElement>) {
    if ((event.target as HTMLElement).closest("a")) event.currentTarget.open = false;
  }

  return (
    <details ref={detailsRef} className="mobile-menu lg:hidden" onClick={closeOnLink}>
      <summary className="fw-nav-link inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-[22px] border border-[var(--fw-green)] px-3 font-medium sm:px-4">
        <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        Menu
      </summary>
      <div className="on-dark absolute inset-x-0 top-full mt-2 max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-[24px] bg-brand-navy px-4 pb-6 pt-2 shadow-3">
        {children}
      </div>
    </details>
  );
}
