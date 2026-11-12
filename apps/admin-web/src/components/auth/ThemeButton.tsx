"use client";

import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { setThemeChoice, useTheme } from "@/lib/use-theme";

/** Light/dark switch for pages outside the console (the console has it in the account menu). */
export function ThemeButton() {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
  return (
    <Button variant="ghost" size="icon" aria-label={label} title={label} data-testid="theme-toggle" onClick={() => setThemeChoice(next)}>
      {theme === "dark" ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  );
}
