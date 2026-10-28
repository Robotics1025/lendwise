"use client";

import { useEffect, useState } from "react";

import { Icon } from "./Icon";

/** localStorage key, the same as the borrower portal and website. */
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
  return (
    <button
      type="button"
      data-testid="theme-toggle"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={`inline-flex size-11 items-center justify-center rounded-full border border-line text-current hover:bg-black/5 dark:hover:bg-white/10 ${className}`}
    >
      <Icon name={theme === "dark" ? "sun" : "moon"} size={20} />
    </button>
  );
}

type Choice = "system" | "dark" | "light";

const CHOICES: { value: Choice; label: string; icon: "monitor" | "moon" | "sun" }[] = [
  { value: "system", label: "Use device setting", icon: "monitor" },
  { value: "dark", label: "Dark mode", icon: "moon" },
  { value: "light", label: "Light mode", icon: "sun" },
];

function systemPrefersDark(): boolean {
  return matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Three-way switch (device · dark · light) for the dark sidebar. "Device" follows the OS live. */
export function ThemeSwitcher({ className = "", tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  const [choice, setChoice] = useState<Choice | null>(null);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch {
      // Storage disabled: fall back to the device setting.
    }
    setChoice(saved === "dark" || saved === "light" ? saved : "system");
  }, []);

  useEffect(() => {
    if (choice !== "system") return;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", media.matches);
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [choice]);

  function pick(next: Choice) {
    try {
      if (next === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      // Private mode or storage disabled: the switch still works for this page view.
    }
    document.documentElement.classList.toggle("dark", next === "dark" || (next === "system" && systemPrefersDark()));
    setChoice(next);
  }

  return (
    <div role="radiogroup" aria-label="Theme" className={`grid grid-cols-3 gap-1 rounded-full p-1 ${tone === "dark" ? "bg-white/10" : "bg-surface-raised ring-1 ring-line"} ${className}`}>
      {CHOICES.map((c) => {
        const selected = choice === c.value;
        return (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={c.label}
            title={c.label}
            onClick={() => pick(c.value)}
            className={`flex h-9 items-center justify-center rounded-full transition-colors duration-150 ${
              selected
                ? tone === "dark"
                  ? "bg-white text-brand-navy shadow-1"
                  : "bg-brand-navy text-white shadow-1 dark:bg-brand-mint dark:text-brand-navy"
                : tone === "dark"
                  ? "text-white/75 hover:bg-white/10 hover:text-white"
                  : "text-text-muted hover:bg-surface hover:text-text"
            }`}
          >
            <Icon name={c.icon} size={18} />
          </button>
        );
      })}
    </div>
  );
}
