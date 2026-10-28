import { POLICY_FIELDS } from "@/lib/limits";
import { proxyGet, proxyWrite } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/limit-policies → LimitPolicyView[] (all versions). */
export async function GET() {
  return proxyGet("/v1/limit-policies");
}

/** POST /v1/limit-policies: LimitPolicyTerms + Idempotency-Key → draft (product_manager). */
export async function POST(request: Request) {
  return proxyWrite(request, "/v1/limit-policies", { fields: POLICY_FIELDS });
}
