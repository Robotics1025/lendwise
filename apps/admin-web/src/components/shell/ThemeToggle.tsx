"use client";

import { Moon, Sun } from "lucide-react";
import type { MouseEvent } from "react";

import { Button } from "@/components/ui/button";
import { setThemeChoice, useTheme } from "@/lib/use-theme";

type ViewTransitionDocument = Document & { startViewTransition?: (update: () => void) => unknown };

/**
 * Round light/dark switch in the header. Like the reference dashboard, the new theme spreads over
 * the page as a growing circle; here it starts from the button itself. Browsers without view
 * transitions, and people who ask for reduced motion, get an instant switch.
 */
export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    const doc = document as ViewTransitionDocument;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || still) {
      setThemeChoice(next);
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    const root = document.documentElement;
    root.style.setProperty("--reveal-x", `${box.left + box.width / 2}px`);
    root.style.setProperty("--reveal-y", `${box.top + box.height / 2}px`);
    doc.startViewTransition(() => setThemeChoice(next));
  }

  return (
    <Button variant="outline" size="icon" className="group size-10 rounded-full" aria-label={`Switch to ${next} theme`} onClick={toggle}>
      {theme === "dark" ? (
        <Sun aria-hidden="true" className="size-5 transition-transform duration-500 group-hover:rotate-45" />
      ) : (
        <Moon aria-hidden="true" className="size-5 transition-transform duration-500 group-hover:-rotate-12" />
      )}
    </Button>
  );
}
