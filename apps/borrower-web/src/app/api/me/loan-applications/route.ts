import { proxyGet } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

const CURSOR = /^[A-Za-z0-9_=.-]{1,512}$/;

/** GET /v1/me/loan-applications?cursor&limit — only these two parameters are forwarded. */
export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const query = new URLSearchParams();
  const cursor = incoming.get("cursor");
  if (cursor && CURSOR.test(cursor)) query.set("cursor", cursor);
  const limit = incoming.get("limit");
  if (limit && /^\d{1,3}$/.test(limit)) query.set("limit", limit);
  const suffix = query.size > 0 ? `?${query}` : "";
  return proxyGet(`/v1/me/loan-applications${suffix}`);
}
