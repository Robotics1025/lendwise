import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/audit-log?account_id&cursor&limit (auditor, admin, credit manager). */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/audit-log", ["account_id", "cursor", "limit"]));
}
