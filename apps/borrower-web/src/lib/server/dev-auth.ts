/**
 * DEV ONLY authentication.
 *
 * The borrower id is stored in an httpOnly cookie and forwarded by the server-side proxy as
 * the backend's `X-Dev-Actor-Id` header. The backend's DevHeaderAuthenticator trusts that
 * header verbatim, so this is NOT authentication: anyone can claim any borrower id.
 * It must be replaced by real, verified credentials before any non-development use.
 */
import { cookies } from "next/headers";

export const DEV_SESSION_COOKIE = "dev_borrower_id";
export const BORROWER_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/** Dev auth is on outside production builds, or when explicitly enabled for local `next start`. */
export function isDevAuthEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ENABLE_DEV_AUTH === "true";
}

export function isValidBorrowerId(value: unknown): value is string {
  return typeof value === "string" && BORROWER_ID_PATTERN.test(value);
}

/** The dev borrower id for this request, or null if not signed in (or dev auth disabled). */
export async function getDevBorrowerId(): Promise<string | null> {
  // Read cookies first so every page using this is rendered per request, never prerendered.
  const store = await cookies();
  if (!isDevAuthEnabled()) return null;
  const value = store.get(DEV_SESSION_COOKIE)?.value;
  return isValidBorrowerId(value) ? value : null;
}
