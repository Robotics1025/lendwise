import { badId, proxyGet, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/loan-applications/{id}/credit-check: the newest credit bureau check (staff). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyGet(`/v1/loan-applications/${encodeURIComponent(id)}/credit-check`);
}

/** POST: ask the bureau again (loan officers and credit managers). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/loan-applications/${encodeURIComponent(id)}/credit-check`, { fields: [] });
}
