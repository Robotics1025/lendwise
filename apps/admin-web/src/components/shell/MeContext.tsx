"use client";

import type { Me } from "@lendwise/api-types";
import { createContext, useContext, type ReactNode } from "react";

const MeContext = createContext<Me | null>(null);

/** The signed-in staff member, fetched once per request by the (console) layout on the server. */
export function MeProvider({ me, children }: { me: Me; children: ReactNode }) {
  return <MeContext.Provider value={me}>{children}</MeContext.Provider>;
}

export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error("useMe must be used inside the console layout");
  return me;
}
