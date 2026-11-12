import { proxyGet } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/portfolio (loan officer, credit manager, operations, auditor). */
export async function GET() {
  return proxyGet("/v1/portfolio");
}
