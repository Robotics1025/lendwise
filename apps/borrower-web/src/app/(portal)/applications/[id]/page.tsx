import type { Metadata } from "next";
import Link from "next/link";
import { ApplicationDetails } from "@/components/ApplicationDetails";
import { Icon } from "@/components/Icon";

export const metadata: Metadata = { title: "Application status" };

export default async function ApplicationPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const { submitted } = await searchParams;
  return (
    <div className="space-y-6">
      <p>
        <Link href="/" className="link inline-flex min-h-11 items-center gap-1 text-sm">
          <Icon name="arrow-left" size={18} />
          Home
        </Link>
      </p>
      <h1 className="page-title">Application status</h1>
      <ApplicationDetails id={id} justSubmitted={submitted === "1"} />
    </div>
  );
}
