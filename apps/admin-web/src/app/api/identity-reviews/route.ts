import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/identity-reviews?status&cursor&limit. */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/identity-reviews", ["status", "cursor", "limit"]));
}
