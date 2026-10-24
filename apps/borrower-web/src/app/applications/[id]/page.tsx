import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ApplicationDetails } from "@/components/ApplicationDetails";
import { getDevBorrowerId } from "@/lib/server/dev-auth";

export const metadata: Metadata = { title: "Application status" };

export default async function ApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const borrowerId = await getDevBorrowerId();
  if (!borrowerId) redirect("/dev-sign-in");
  const { id } = await params;
  const { submitted } = await searchParams;
  return (
    <div className="space-y-6">
      <p>
        <Link href="/applications" className="link text-sm">
          ← My applications
        </Link>
      </p>
      <h1 className="page-title">Application status</h1>
      <ApplicationDetails id={id} borrowerId={borrowerId} justSubmitted={submitted === "1"} />
    </div>
  );
}
