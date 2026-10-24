import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DevSignInForm } from "@/components/DevSignInForm";
import { getDevBorrowerId, isDevAuthEnabled } from "@/lib/server/dev-auth";

export const metadata: Metadata = { title: "Dev sign-in" };

export const dynamic = "force-dynamic";

export default async function DevSignInPage() {
  if (!isDevAuthEnabled()) notFound();
  const current = await getDevBorrowerId();
  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-xl space-y-6 px-4 py-8 outline-none">
      <h1 className="page-title">Dev sign-in</h1>
      <div className="notice-dev" role="note">
        <p className="font-semibold">DEV ONLY: this is not real authentication.</p>
        <p className="mt-1">
          The id you enter is stored in an httpOnly cookie and sent to the backend as the{" "}
          <code>X-Dev-Actor-Id</code> header with the <code>borrower</code> role. Nothing is verified,
          so anyone can act as any borrower. It is disabled in production builds unless{" "}
          <code>ENABLE_DEV_AUTH=true</code>.
        </p>
      </div>
      <div className="card">
        <DevSignInForm initialId={current ?? undefined} />
      </div>
    </main>
  );
}
