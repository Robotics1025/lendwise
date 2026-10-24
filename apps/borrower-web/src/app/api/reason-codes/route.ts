import { proxyGet } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/**
 * GET /v1/reason-codes. The contract lists it as staff-only; the portal uses only `borrower_text`
 * and degrades to general wording when the backend refuses (contract gap reported in C6).
 */
export async function GET() {
  return proxyGet("/v1/reason-codes");
}
