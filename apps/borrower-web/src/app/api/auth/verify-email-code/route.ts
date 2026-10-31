import { authPost, withNormalisedEmail } from "@/lib/server/auth-route";

/** POST /v1/auth/verify-email-code: the 6-digit sign-up code. Success signs the borrower in. */
export async function POST(request: Request) {
  return authPost(request, "/v1/auth/verify-email-code", { startsSession: true, transform: withNormalisedEmail });
}
