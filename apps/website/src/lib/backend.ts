import "server-only";

const DEFAULT_BACKEND = "http://localhost:8000";

export function backendUrl(path = ""): string {
  return `${(process.env.BACKEND_URL || DEFAULT_BACKEND).replace(/\/+$/, "")}${path}`;
}

export function jsonError(status: number, error: string, detail: string): Response {
  return Response.json({ error, detail }, { status, headers: { "Cache-Control": "no-store" } });
}
