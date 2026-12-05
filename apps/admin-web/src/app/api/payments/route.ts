import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/payments?status&kind&limit&offset: every payout and repayment attempt, newest first. */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/payments", ["status", "kind", "limit", "offset"]));
}
