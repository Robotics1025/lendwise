import { proxyGet, proxyWrite, withQuery } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/staff?cursor&limit (admin, auditor). */
export async function GET(request: Request) {
  return proxyGet(withQuery(request, "/v1/staff", ["cursor", "limit"]));
}

/** POST /v1/staff: `{email, full_name, roles}` + Idempotency-Key (admin). Sends the invite email. */
export async function POST(request: Request) {
  return proxyWrite(request, "/v1/staff", { fields: ["email", "full_name", "roles"] });
}
