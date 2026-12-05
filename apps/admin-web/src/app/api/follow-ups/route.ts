import { badId, proxyGet, RESOURCE_ID } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

const MAX_LOANS = 200;

/** GET /v1/follow-ups?loan_id=…: one follow-up line per late loan for the list (ADR 0031). */
export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.getAll("loan_id").slice(0, MAX_LOANS);
  if (ids.length === 0 || !ids.every((id) => RESOURCE_ID.test(id))) return badId();
  const query = new URLSearchParams();
  for (const id of ids) query.append("loan_id", id);
  return proxyGet(`/v1/follow-ups?${query.toString()}`);
}
