import { badId, proxyGet, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/loans/{id} → LoanDetail (loan, every payment attempt, journal). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyGet(`/v1/loans/${encodeURIComponent(id)}`);
}
