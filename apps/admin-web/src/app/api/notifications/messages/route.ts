import { proxyWrite } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/notifications/messages: `{borrower_ids, channel, title, text, purpose}` + Idempotency-Key (admin). */
export async function POST(request: Request) {
  return proxyWrite(request, "/v1/notifications/messages", { fields: ["borrower_ids", "channel", "title", "text", "purpose"] });
}
