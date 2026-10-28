import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST …/borrowing-limit/adjustments: `{limit, reason}` + Idempotency-Key (credit_manager; audited). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/borrowers/${encodeURIComponent(id)}/borrowing-limit/adjustments`, {
    fields: ["limit", "reason"],
  });
}
