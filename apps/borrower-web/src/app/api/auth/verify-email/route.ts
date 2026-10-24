import { authPost } from "@/lib/server/auth-route";

export async function POST(request: Request) {
  return authPost(request, "/v1/auth/verify-email", { startsSession: true });
}
