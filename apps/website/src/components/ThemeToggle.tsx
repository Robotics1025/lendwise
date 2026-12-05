"use client";

import { useEffect, useState } from "react";

/** localStorage key shared with the borrower portal so the choice carries across. */
export const THEME_KEY = "lw-theme";

type Theme = "light" | "dark";

/**
 * Runs in <head> before first paint so the page never flashes the wrong theme.
 * Order: saved choice, then the operating-system setting.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.classList.toggle("dark",t==="dark")}catch(e){}})();`;

export function ThemeToggle({ className = "" }: { className?: string }) {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    setTheme(document.documentElement.classList.contains("dark") ? "dark" : "light");
  }, []);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Private mode or storage disabled: the toggle still works for this page view.
    }
    setTheme(next);
  }

  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  // Theme switch from the design (236:14286 light, 236:14289 dark): 44 px circle, green ring,
  // Lucide moon in light mode and sun in dark mode. CSS picks the icon so it never flashes.
  return (
    <button
      type="button"
      data-testid="theme-toggle"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={`fw-theme-toggle relative inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[22px] ${className}`}
    >
      <img src="/images/figma/icon-moon.svg" alt="" width={24} height={24} className="fw-only-light" />
      <img src="/images/figma/icon-sun.svg" alt="" width={24} height={24} className="fw-only-dark" />
    </button>
  );
}
