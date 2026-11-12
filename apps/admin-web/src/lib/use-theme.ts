"use client";

import { useEffect, useSyncExternalStore } from "react";

import { THEME_KEY } from "./theme";

export type Theme = "light" | "dark";
/** What the person picked: a fixed theme, or "system" to follow the device. */
export type ThemeChoice = Theme | "system";

const CHOICE_EVENT = "lw-theme-choice";

function currentTheme(): Theme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

function subscribeTheme(onChange: () => void): () => void {
  // The theme lives on <html> (set first by THEME_INIT_SCRIPT), so watch the class itself: every
  // switch, wherever it is, stays in step.
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

/** The theme on screen now ("light" on the server). */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, currentTheme, () => "light");
}

function readChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

function subscribeChoice(onChange: () => void): () => void {
  window.addEventListener(CHOICE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHOICE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function systemTheme(): Theme {
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Saves the choice and applies it to <html> at once. */
export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch {
    // Storage disabled: the choice still holds for this page view.
  }
  const theme = choice === "system" ? systemTheme() : choice;
  document.documentElement.classList.toggle("dark", theme === "dark");
  window.dispatchEvent(new Event(CHOICE_EVENT));
}

/**
 * The saved choice ("system" on the server and when nothing is saved). While it is "system" the
 * page follows the device setting live.
 */
export function useThemeChoice(): ThemeChoice {
  const choice = useSyncExternalStore(subscribeChoice, readChoice, () => "system" as const);
  useEffect(() => {
    if (choice !== "system") return;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", media.matches);
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [choice]);
  return choice;
}
