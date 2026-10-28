import { VERSION, badId, proxyWrite } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/limit-policies/{version}/publication + Idempotency-Key (product_approver who is not the author). */
export async function POST(request: Request, { params }: { params: Promise<{ version: string }> }) {
  const { version } = await params;
  if (!VERSION.test(version)) return badId();
  return proxyWrite(request, `/v1/limit-policies/${version}/publication`, { fields: [] });
}
