import { authPost, withNormalisedEmail } from "@/lib/server/auth-route";

/** POST /v1/auth/forgot-password: emails a 6-digit recovery code (always 202). */
export async function POST(request: Request) {
  return authPost(request, "/v1/auth/forgot-password", { transform: withNormalisedEmail });
}
