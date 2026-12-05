"use client";

import { useEffect } from "react";

import { toast } from "@/lib/alerts";
import { takeFlash } from "@/lib/flash";

import { displayName, useMe } from "./MeContext";

/** Greets a staff member once, right after they sign in. */
export function Flash() {
  const me = useMe();
  useEffect(() => {
    const flash = takeFlash();
    if (flash === "signed-in" || flash === "password-set") void toast(`Welcome back, ${displayName(me).split(" ")[0]}`);
  }, [me]);
  return null;
}
