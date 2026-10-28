import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/loan-applications?status&assignee&cursor&limit. */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/loan-applications", ["status", "assignee", "cursor", "limit"]));
}
