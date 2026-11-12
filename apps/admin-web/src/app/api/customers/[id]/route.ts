import { badId, proxyGet, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/customers/{id} → Customer (Customer 360). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyGet(`/v1/customers/${encodeURIComponent(id)}`);
}
