import { DOCUMENT_KINDS, badId, proxyImage, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/**
 * Streams GET /v1/identity-reviews/{account_id}/documents/{kind} (image/jpeg) with
 * `Cache-Control: no-store`. The backend records every read in the audit log.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string; kind: string }> }) {
  const { id, kind } = await params;
  if (!validIds(id) || !(DOCUMENT_KINDS as readonly string[]).includes(kind)) return badId();
  return proxyImage(`/v1/identity-reviews/${encodeURIComponent(id)}/documents/${kind}`);
}
