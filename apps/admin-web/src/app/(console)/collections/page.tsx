import { redirect } from "next/navigation";

/** Collections is now the Late payers tab of Loans. */
export default function CollectionsPage() {
  redirect("/loans?status=overdue");
}
