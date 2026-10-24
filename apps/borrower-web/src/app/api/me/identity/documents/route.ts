import { proxyMultipart } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** POST /v1/me/identity/documents: multipart `kind` + `file`, forwarded byte for byte. */
export async function POST(request: Request) {
  return proxyMultipart(request, "/v1/me/identity/documents");
}
