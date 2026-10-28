import { sessionPost } from "@/lib/server/auth-route";

/** POST /v1/auth/set-password (staff invite links). Signs the new member in on success. */
export async function POST(request: Request) {
  return sessionPost(request, "/v1/auth/set-password", { fields: ["token", "password"] });
}
