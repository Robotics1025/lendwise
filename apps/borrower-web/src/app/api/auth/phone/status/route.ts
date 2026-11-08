import { authPost } from "@/lib/server/auth-route";

/** Whether the holder of a Firebase SMS proof enters a PIN or creates one. */
export async function POST(request: Request) {
  return authPost(request, "/v1/auth/phone/status");
}
