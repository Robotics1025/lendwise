import { badId, proxyGet, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/borrowers/{id}/borrowing-limit → BorrowingLimit + history (loan_officer, credit_manager, auditor). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyGet(`/v1/borrowers/${encodeURIComponent(id)}/borrowing-limit`);
}
