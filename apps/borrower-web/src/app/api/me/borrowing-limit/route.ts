import { proxyGet } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** GET /v1/me/borrowing-limit → BorrowingLimit (ADR 0007). */
export async function GET() {
  return proxyGet("/v1/me/borrowing-limit");
}
