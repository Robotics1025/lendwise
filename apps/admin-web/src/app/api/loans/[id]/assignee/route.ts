import { badId, proxyWrite, validIds } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** PUT /v1/loans/{id}/assignee: take a late loan, or (managers) give it to someone. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validIds(id)) return badId();
  return proxyWrite(request, `/v1/loans/${encodeURIComponent(id)}/assignee`, { method: "PUT", fields: ["staff_id", "staff_name"] });
}
