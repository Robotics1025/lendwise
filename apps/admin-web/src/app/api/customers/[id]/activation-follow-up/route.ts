import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** PUT /v1/customers/{id}/activation-follow-up: `{outcome}` (admin). */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/customers/${encodeURIComponent(id)}/activation-follow-up`, { method: "PUT", fields: ["outcome"] });
}
