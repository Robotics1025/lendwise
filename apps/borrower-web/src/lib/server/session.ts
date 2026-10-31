/**
 * Borrower sessions (docs/api/mvp-contract.md, "Accounts and sign-in").
 *
 * The backend issues an opaque session token. The portal keeps it only in an httpOnly cookie and
 * forwards it as `Authorization: Bearer`; browser JavaScript never sees it.
 */
import type { Me, Session } from "@lendwise/api-types";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { cache } from "react";

import { backendUrl } from "./backend";

export const SESSION_COOKIE = "lw_session";
const TOKEN = /^[A-Za-z0-9_-]{16,256}$/;

/** `persistent: false` ("Remember me" unticked) makes a browser-session cookie that ends when the browser closes. */
export function setSessionCookie(response: NextResponse, session: Session, persistent = true): void {
  response.cookies.set(SESSION_COOKIE, session.token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(persistent ? { expires: new Date(session.expires_at) } : {}),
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
  return value && TOKEN.test(value) ? value : null;
}

export type AccountState =
  | { status: "signed-in"; me: Me }
  | { status: "anonymous" }
  | { status: "unavailable" };

/** The signed-in account for this request (one backend call per request, shared by layouts). */
export const getAccount = cache(async (): Promise<AccountState> => {
  const token = await getSessionToken();
  if (!token) return { status: "anonymous" };
  try {
    const response = await fetch(backendUrl("/v1/me"), {
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401) return { status: "anonymous" };
    if (!response.ok) return { status: "unavailable" };
    return { status: "signed-in", me: (await response.json()) as Me };
  } catch {
    return { status: "unavailable" };
  }
});
