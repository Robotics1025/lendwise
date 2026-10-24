import "server-only";
import { NextResponse } from "next/server";
import { DEV_ROLES } from "./session";

const DEFAULT_BACKEND = "http://localhost:8000";
const APPLICATION_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export function backendUrl(): string {
  return (process.env.BACKEND_URL || DEFAULT_BACKEND).replace(/\/+$/, "");
}

export function isValidApplicationId(id: string): boolean {
  return APPLICATION_ID_PATTERN.test(id);
}

export function jsonError(status: number, error: string, detail: string): NextResponse {
  return NextResponse.json({ error, detail }, { status, headers: { "Cache-Control": "no-store" } });
}

/** Server-side call to the backend with dev auth headers injected. */
export async function callBackend(
  path: string,
  actorId: string,
  init: { method?: string; body?: string; headers?: Record<string, string> } = {},
): Promise<NextResponse> {
  let res: Response;
  try {
    res = await fetch(`${backendUrl()}${path}`, {
      method: init.method ?? "GET",
      body: init.body,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
        "X-Dev-Actor-Id": actorId,
        "X-Dev-Actor-Roles": DEV_ROLES,
      },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return jsonError(502, "backend_unavailable", "The lending service could not be reached. Try again.");
  }
  const text = await res.text();
  return new NextResponse(text || null, {
    status: res.status,
    headers: {
      "Content-Type": res.headers.get("Content-Type") ?? "application/json",
      "Cache-Control": "no-store",
    },
  });
}
