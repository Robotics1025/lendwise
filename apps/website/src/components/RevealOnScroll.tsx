"use client";

import { useEffect } from "react";

/**
 * One-time fade/translate-y 12 px for [data-reveal] elements (240 ms ease-out, 40 ms stagger via
 * --reveal-i). Content is visible by default: hiding only starts once this runs, so no-JS and
 * reduced-motion visitors always see everything.
 */
export function RevealOnScroll() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;
    const root = document.documentElement;
    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    // Anything already on screen is revealed at once, without a flash.
    const fold = window.innerHeight;
    for (const el of targets) {
      if (el.getBoundingClientRect().top < fold) el.classList.add("is-revealed");
      else observer.observe(el);
    }
    root.classList.add("reveal-ready");
    return () => observer.disconnect();
  }, []);
  return null;
}
