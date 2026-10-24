import Link from "next/link";
import { redirect } from "next/navigation";
import { ApplicationReview } from "@/components/ApplicationReview";
import { currentActorId } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actorId = await currentActorId();
  if (!actorId) redirect("/dev/sign-in");
  return (
    <div className="space-y-4">
      <Link href="/" className="text-sm underline">← Back to applications</Link>
      <h1 className="text-2xl font-bold">
        Application <code className="font-mono text-xl break-all">{id}</code>
      </h1>
      <ApplicationReview applicationId={id} actorId={actorId} />
    </div>
  );
}
