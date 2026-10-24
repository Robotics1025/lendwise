import { proxyPost } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/loan-quotes (public): a non-binding price computed by the backend. */
export async function POST(request: Request) {
  return proxyPost(request, "/v1/loan-quotes", { public: true });
}
