"use client";

import type { Me } from "@lendwise/api-types";
import { createContext, useContext, type ReactNode } from "react";

const MeContext = createContext<Me | null>(null);

/** The signed-in staff member, read once per request by the console layout. */
export function MeProvider({ me, children }: { me: Me; children: ReactNode }) {
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside the console layout");
  return me;
}

export function displayName(me: Me): string {
  return me.display_name?.trim() || me.email?.split("@")[0] || "Staff";
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function roleLabel(me: Me): string {
  return me.roles.includes("admin") ? "Admin" : me.roles.includes("auditor") ? "Auditor" : "Staff";
}
