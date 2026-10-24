import { proxyGet } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/loan-products/published (public) → PublishedProduct[] open for applications. */
export async function GET() {
  return proxyGet("/v1/loan-products/published", { public: true });
}
