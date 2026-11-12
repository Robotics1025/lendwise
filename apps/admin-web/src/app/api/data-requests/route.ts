import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/data-requests?status&limit (admin, operations, auditor): data-rights requests, soonest due first. */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/data-requests", ["status", "limit"]));
}
