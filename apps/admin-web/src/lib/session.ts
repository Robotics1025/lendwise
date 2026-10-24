import "server-only";
import { cookies } from "next/headers";

/** DEV ONLY: officer identity held in an httpOnly cookie and turned into dev auth headers by the proxy. */
export const DEV_ACTOR_COOKIE = "admin_dev_actor_id";
export const DEV_ROLES = "loan_officer";

const ACTOR_ID_PATTERN = /^[A-Za-z0-9._:@-]{1,64}$/;

export function isValidActorId(value: unknown): value is string {
  return typeof value === "string" && ACTOR_ID_PATTERN.test(value);
}

export function devAuthEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ADMIN_ENABLE_DEV_AUTH === "true";
}

export async function currentActorId(): Promise<string | null> {
  if (!devAuthEnabled()) return null;
  const jar = await cookies();
  const value = jar.get(DEV_ACTOR_COOKIE)?.value;
  return isValidActorId(value) ? value : null;
}
