import { proxyGet, proxyPost } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/me/identity → IdentityView. */
export async function GET() {
  return proxyGet("/v1/me/identity");
}

/** PUT /v1/me/identity with `{nin, card_number, date_of_birth}` → IdentityView. */
export async function PUT(request: Request) {
  return proxyPost(request, "/v1/me/identity", { method: "PUT" });
}
