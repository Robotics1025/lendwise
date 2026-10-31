import { authPost, withNormalisedEmail } from "@/lib/server/auth-route";

/** POST /v1/auth/verify-reset-code: a correct recovery code returns a short-lived reset token. */
export async function POST(request: Request) {
  return authPost(request, "/v1/auth/verify-reset-code", { transform: withNormalisedEmail });
}
