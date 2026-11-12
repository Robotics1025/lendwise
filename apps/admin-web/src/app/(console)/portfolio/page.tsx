import { permanentRedirect } from "next/navigation";

/** Portfolio is now Reports, under Settings. */
export default function PortfolioPage() {
  permanentRedirect("/settings/reports");
}
