import { authPost, withNormalisedEmail } from "@/lib/server/auth-route";

export async function POST(request: Request) {
  return authPost(request, "/v1/auth/signup", { transform: withNormalisedEmail });
}
