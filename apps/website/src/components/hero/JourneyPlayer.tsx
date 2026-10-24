"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Plays the CSS phone animation only while it is on screen (saves battery on cheap phones). */
export function JourneyPlayer({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      el.dataset.playing = String(entry.isIntersecting);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} data-testid="phone-journey" data-playing="true" role="img" aria-label={label} className="pj">
      {children}
    </div>
  );
}
