"use client";

import { useEffect } from "react";

/**
 * Reveals elements marked `data-reveal` ("up", "left" or "right") one by one as each reaches the
 * lower part of the screen, and hides them again once they leave the screen, so the motion replays
 * every time you scroll back to them. Content stays visible without JavaScript: elements are only hidden once this has run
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
          entry.target.classList.toggle("is-revealed", entry.isIntersecting);
        }
      },
      // Each element appears as it crosses ~78% of the screen height, so pieces come in one at a time.
      { rootMargin: "0px 0px -22% 0px", threshold: 0 },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);
  return null;
}
