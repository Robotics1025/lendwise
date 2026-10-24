import { authPost } from "@/lib/server/auth-route";

/** Exchanges a Firebase Authentication ID token (Google provider) for a portal session. */
export async function POST(request: Request) {
  return authPost(request, "/v1/auth/google", { startsSession: true });
}
