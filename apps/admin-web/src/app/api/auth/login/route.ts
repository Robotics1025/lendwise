import { sessionPost, withNormalisedEmail } from "@/lib/server/auth-route";

/** POST /v1/auth/login. Sets `lw_staff_session`; the browser receives only `{ me }`. */
export async function POST(request: Request) {
  return sessionPost(request, "/v1/auth/login", { fields: ["email", "password"], transform: withNormalisedEmail });
}
