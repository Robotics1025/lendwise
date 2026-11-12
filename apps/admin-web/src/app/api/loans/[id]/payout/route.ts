import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/loans/{id}/payout (operations): send a held payout or retry a failed one. No body fields. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/loans/${encodeURIComponent(id)}/payout`, { fields: [] });
}
