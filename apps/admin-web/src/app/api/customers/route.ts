import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/customers?query&cursor&limit: borrower accounts, newest first. */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/customers", ["query", "cursor", "limit"]));
}
