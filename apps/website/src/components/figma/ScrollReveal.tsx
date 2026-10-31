"use client";

import { useEffect } from "react";

/**
 * Reveals elements marked `data-reveal` ("up", "left" or "right") as they scroll into view.
 * Content stays visible without JavaScript: elements are only hidden once this has run
 * (it adds `reveal-ready` to <html>), and reduced motion skips the movement in CSS.
 */
export function ScrollReveal() {
  useEffect(() => {
    const root = document.documentElement;
    const items = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!("IntersectionObserver" in window) || items.length === 0) return;
    root.classList.add("reveal-ready");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -12% 0px", threshold: 0.15 },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);
  return null;
}
