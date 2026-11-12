import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/support/tickets?status=&cursor=&limit= (support readers). */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/support/tickets", ["status", "cursor", "limit"]));
}
