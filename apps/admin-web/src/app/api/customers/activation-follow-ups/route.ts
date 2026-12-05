import { proxyGet } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/customers/activation-follow-ups: the latest follow-up outcome per borrower. */
export async function GET() {
  return proxyGet("/v1/customers/activation-follow-ups");
}
