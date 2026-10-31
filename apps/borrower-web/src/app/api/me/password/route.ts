import { authPost } from "@/lib/server/auth-route";

/** POST /v1/me/password: the last sign-up step sets the password on the signed-in account. */
export async function POST(request: Request) {
  return authPost(request, "/v1/me/password", { withSession: true });
}
