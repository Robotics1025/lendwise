import { authPost } from "@/lib/server/auth-route";

export async function POST(request: Request) {
  return authPost(request, "/v1/auth/phone/reset-pin", { startsSession: true });
}
