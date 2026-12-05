import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/notifications/log?borrower_id&kind&cursor&limit: the staff delivery log. */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/notifications/log", ["borrower_id", "kind", "cursor", "limit"]));
}
