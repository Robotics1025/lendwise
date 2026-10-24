import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ApplicationsList } from "@/components/ApplicationsList";
import { getDevBorrowerId } from "@/lib/server/dev-auth";

export const metadata: Metadata = { title: "My applications" };

export default async function ApplicationsPage() {
  const borrowerId = await getDevBorrowerId();
  if (!borrowerId) redirect("/dev-sign-in");
  return (
    <div className="space-y-6">
      <h1 className="page-title">My applications</h1>
      <p className="notice-info" role="note">
        This list only shows applications submitted from <strong>this browser</strong>. The
        service does not yet offer a way to list all of your applications, so ones made on another
        device, or before clearing this browser&apos;s data, will not appear here. Each status
        shown is fetched live.
      </p>
      <ApplicationsList borrowerId={borrowerId} />
    </div>
  );
}
