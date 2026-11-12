import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/loans?status&borrower_id&limit (loan officer, credit manager, operations, auditor). */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/loans", ["status", "borrower_id", "limit"]));
}
