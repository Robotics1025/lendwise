import { badId, proxyImage, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/**
 * Streams GET /v1/customers/{id}/avatar (image/jpeg): the profile photo the borrower chose
 * (ADR 0021). Not ID evidence; never shown in the identity review.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyImage(`/v1/customers/${encodeURIComponent(id)}/avatar`);
}
