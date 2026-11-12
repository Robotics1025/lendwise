import { permanentRedirect } from "next/navigation";

/** Borrowing limits moved under Settings. */
export default function LimitsPage() {
  permanentRedirect("/settings/limits");
}
