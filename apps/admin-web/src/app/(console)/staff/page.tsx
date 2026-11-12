import { permanentRedirect } from "next/navigation";

/** Staff moved under Settings. */
export default function StaffPage() {
  permanentRedirect("/settings/staff");
}
