import { proxyPost } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return proxyPost(request, "/v1/loan-applications", { idempotent: true });
}
