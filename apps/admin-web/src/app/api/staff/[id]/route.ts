import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** PATCH /v1/staff/{id}: `{roles?, active?}` + Idempotency-Key (admin). Self-protection 409s pass through. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/staff/${encodeURIComponent(id)}`, { method: "PATCH", fields: ["roles", "active"] });
}
