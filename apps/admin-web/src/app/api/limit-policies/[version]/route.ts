import { POLICY_FIELDS } from "@/lib/limits";
import { VERSION, badId, proxyWrite } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** PATCH /v1/limit-policies/{version}: the author edits a draft (product_manager). */
export async function PATCH(request: Request, { params }: { params: Promise<{ version: string }> }) {
  const { version } = await params;
  if (!VERSION.test(version)) return badId();
  return proxyWrite(request, `/v1/limit-policies/${version}`, { method: "PATCH", fields: POLICY_FIELDS });
}
