import { proxyGet, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/collections?limit&offset: active loans with money overdue, most days overdue first. */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/collections", ["limit", "offset"]));
}
