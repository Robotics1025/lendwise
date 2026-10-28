import "server-only";
import type { Me } from "@lendwise/api-types";
import { redirect } from "next/navigation";

import { getAccount } from "./session";

/** The signed-in member for a console page. The layout has already gated access; this is a backstop. */
export async function currentMe(): Promise<Me> {
  const account = await getAccount();
  if (account.status !== "signed-in") redirect("/signin");
  return account.me;
}
