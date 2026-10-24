import Link from "next/link";
import { ApplicationLookup } from "@/components/ApplicationLookup";
import { currentActorId } from "@/lib/session";

export default async function Home() {
  const actorId = await currentActorId();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Loan applications</h1>

      {!actorId && (
        <div className="card border-l-4 border-amber-500">
          <p>
            You are not signed in. <Link href="/dev/sign-in" className="underline">Sign in (dev)</Link> as a loan officer to review applications.
          </p>
        </div>
      )}

      <section aria-labelledby="lookup-heading" className="card">
        <h2 id="lookup-heading" className="card-title">Look up an application</h2>
        <ApplicationLookup />
      </section>

      <section aria-labelledby="queue-heading" className="card border-dashed">
        <h2 id="queue-heading" className="card-title">
          Review queue <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-semibold uppercase text-slate-700 dark:bg-slate-700 dark:text-slate-200">Coming soon</span>
        </h2>
        <p className="text-slate-600 dark:text-slate-300">
          Placeholder. The backend does not yet expose a list/queue endpoint for submitted applications,
          so applications must be opened by id. A paginated queue of applications awaiting decision will appear here.
        </p>
      </section>
    </div>
  );
}
