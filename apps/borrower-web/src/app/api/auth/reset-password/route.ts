import { authPost } from "@/lib/server/auth-route";

/** POST /v1/auth/reset-password: sets the new password and signs the borrower in. */
export async function POST(request: Request) {
  return authPost(request, "/v1/auth/reset-password", { startsSession: true });
}
