import { proxyPost } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/me/identity/submission → IdentityView with status `pending`. */
export async function POST(request: Request) {
  return proxyPost(request, "/v1/me/identity/submission", { emptyBody: true });
}
