import { notFound } from "next/navigation";
import { DevSignInForm } from "@/components/DevSignInForm";
import { currentActorId, devAuthEnabled } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DevSignInPage() {
  if (!devAuthEnabled()) notFound();
  const actorId = await currentActorId();
  return (
    <div className="mx-auto max-w-lg space-y-6">
      <h1 className="text-2xl font-bold">Dev sign-in</h1>
      <div role="note" className="rounded-md border-2 border-amber-500 bg-amber-50 p-4 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
        <p className="font-bold">DEV ONLY. NOT REAL AUTHENTICATION.</p>
        <p className="mt-1 text-sm">
          The id you enter is trusted as-is and sent to the backend as <code>X-Dev-Actor-Id</code> with the
          <code> loan_officer</code> role. Real deployments must use verified credentials.
        </p>
      </div>
      <section className="card">
        <DevSignInForm currentActorId={actorId} />
      </section>
    </div>
  );
}
