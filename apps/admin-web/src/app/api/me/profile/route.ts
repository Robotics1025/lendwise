import { proxyWrite } from "@/lib/server/routes";

export const dynamic = "force-dynamic";

/** PATCH /v1/me/staff-profile: `{full_name}` for the signed-in staff member. */
export async function PATCH(request: Request) {
  return proxyWrite(request, "/v1/me/staff-profile", { method: "PATCH", fields: ["full_name"] });
}
