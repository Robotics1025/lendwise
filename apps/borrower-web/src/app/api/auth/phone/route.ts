import { authPost } from "@/lib/server/auth-route";

/** Exchanges a Firebase ID token proving an SMS code for a portal session. */
export async function POST(request: Request) {
  return authPost(request, "/v1/auth/phone", { startsSession: true });
}
