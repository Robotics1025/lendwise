import { badId, proxyGet, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/support/tickets/{id}: the thread. A responder's read marks borrower messages read. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyGet(`/v1/support/tickets/${encodeURIComponent(id)}`);
}
