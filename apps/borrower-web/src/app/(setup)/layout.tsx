import { redirect } from "next/navigation";

import { getAccount } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/**
 * Onboarding shell: only for signed-in borrowers who haven't finished setting up. The page draws
 * the whole Figma "Personal onboarding" frame (sidebar and content); this only gates access.
 */
export default async function SetupLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const account = await getAccount();
  if (account.status === "anonymous") redirect("/signin?next=/onboarding");
  if (account.status === "signed-in" && account.me.onboarding_completed) redirect("/");
  return (
    <div className="onb min-h-dvh">
      {account.status === "unavailable" ? (
        <main id="main" tabIndex={-1} className="mx-auto max-w-xl px-4 py-16 outline-none">
          <p role="alert" className="text-[var(--onb-muted)]">
            We can&apos;t reach our service right now. Please refresh this page in a minute.
          </p>
        </main>
      ) : (
        children
      )}
    </div>
  );
}
