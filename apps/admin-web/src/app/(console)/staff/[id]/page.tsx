import { permanentRedirect } from "next/navigation";

/** Staff moved under Settings; members are edited from the list, which has no page per person. */
export default function StaffMemberPage() {
  permanentRedirect("/settings/staff");
}
