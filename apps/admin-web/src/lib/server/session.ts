/**
 * Staff sessions (docs/api/mvp-contract.md, "Staff accounts and admin sign-in").
 *
 * The backend issues an opaque session token on POST /v1/auth/login or /v1/auth/set-password. The
 * console keeps it only in the httpOnly cookie `lw_staff_session` and forwards it as
 * `Authorization: Bearer`; browser JavaScript never sees it.
 */
import "server-only";
import type { Me, Session } from "@lendwise/api-types";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { cache } from "react";

import { backendUrl } from "./backend";

export const SESSION_COOKIE = "lw_staff_session";
/** Same shape check as the borrower portal: URL-safe characters, 16–256 long. */
export const SESSION_TOKEN = /^[A-Za-z0-9_-]{16,256}$/;

export function isValidSessionToken(value: unknown): value is string {
  return typeof value === "string" && SESSION_TOKEN.test(value);
}

export function setSessionCookie(response: NextResponse, session: Session): void {
  response.cookies.set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(session.expires_at),
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getSessionToken(): Promise<string | null> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  return isValidSessionToken(value) ? value : null;
}

export type AccountState =
  | { status: "signed-in"; me: Me }
  | { status: "anonymous" }
  | { status: "unavailable" };

/** The signed-in account for this request (one backend call per request, shared by layout and page). */
export const getAccount = cache(async (): Promise<AccountState> => {
  const token = await getSessionToken();
  if (!token) return { status: "anonymous" };
  try {
    const response = await fetch(backendUrl("/v1/me"), {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    // 401: expired or revoked; 403: the account was deactivated. Either way, sign in again.
    if (response.status === 401 || response.status === 403) return { status: "anonymous" };
    if (!response.ok) return { status: "unavailable" };
    return { status: "signed-in", me: (await response.json()) as Me };
  } catch {
    return { status: "unavailable" };
  }
});
