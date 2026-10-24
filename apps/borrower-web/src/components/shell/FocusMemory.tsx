"use client";

import { useEffect } from "react";

import { rememberActivation } from "@/lib/focus-memory";

/** Records clicks and Enter presses on links and buttons (see lib/focus-memory). */
export function FocusMemory() {
  useEffect(() => {
    document.addEventListener("click", rememberActivation, true);
    return () => document.removeEventListener("click", rememberActivation, true);
  }, []);
  return null;
}
