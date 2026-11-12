"use client";

/*
 * Day/night switch. The look (a pill track whose knob slides between a sun and a moon, with a sky
 * that darkens and a few stars) is adapted from the day/night toggle switches on Uiverse.io
 * (https://uiverse.io, MIT licence). Rewritten here with the console's tokens and Tailwind.
 */
import { useEffect, useState } from "react";

import { THEME_KEY } from "../ThemeToggle";

function isDark(): boolean {
  return document.documentElement.classList.contains("dark");
}

/**
 * A real switch (role="switch", aria-checked) for dark mode. It saves an explicit choice like the
 * account menu's three-way switch, and follows the <html> class so the two never disagree.
 */
export function ThemeSwitch({ className = "" }: { className?: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    setDark(isDark());
    const observer = new MutationObserver(() => setDark(isDark()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  function toggle() {
    const next = !isDark();
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      // Storage disabled: the switch still works for this page view.
    }
    setDark(next);
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark mode"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggle}
      data-testid="theme-switch"
      className={`relative inline-flex h-8 w-[3.75rem] shrink-0 items-center overflow-hidden rounded-full p-1 ring-1 ring-line transition-colors duration-500 ${
        dark ? "bg-[#0b1d33]" : "bg-[#cfe8fb]"
      } ${className}`}
    >
      {/* Stars fade in at night. */}
      <span aria-hidden="true" className={`absolute inset-0 transition-opacity duration-500 ${dark ? "opacity-100" : "opacity-0"}`}>
        <span className="absolute left-2 top-2 size-[3px] rounded-full bg-white" />
        <span className="absolute left-4 top-[1.15rem] size-[2px] rounded-full bg-white/80" />
        <span className="absolute left-[1.6rem] top-[0.45rem] size-[2px] rounded-full bg-white/70" />
      </span>
      {/* A cloud drifts out by day. */}
      <span
        aria-hidden="true"
        className={`absolute right-1.5 top-[0.95rem] h-2 w-5 rounded-full bg-white transition-all duration-500 ${dark ? "translate-x-4 opacity-0" : "opacity-90"}`}
      />
      <span
        aria-hidden="true"
        className={`relative size-6 rounded-full shadow-1 transition-all duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          dark ? "translate-x-[1.75rem] bg-[#e8edf2]" : "translate-x-0 bg-[#ffc83d]"
        }`}
      >
        {/* Moon craters. */}
        <span className={`absolute left-1.5 top-1 size-2 rounded-full bg-[#c7d0da] transition-opacity duration-300 ${dark ? "opacity-100" : "opacity-0"}`} />
        <span className={`absolute bottom-1 right-1.5 size-1.5 rounded-full bg-[#c7d0da] transition-opacity duration-300 ${dark ? "opacity-100" : "opacity-0"}`} />
      </span>
    </button>
  );
}
