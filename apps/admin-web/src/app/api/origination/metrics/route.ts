import { proxyGet } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

export async function GET() {
  return proxyGet("/v1/origination/metrics");
}
