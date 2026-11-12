import { permanentRedirect } from "next/navigation";

/** Products moved under Settings. */
export default function ProductsPage() {
  permanentRedirect("/settings/products");
}
