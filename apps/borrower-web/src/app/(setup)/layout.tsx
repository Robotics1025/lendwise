import { redirect } from "next/navigation";

import { Logo } from "@/components/Logo";
import { SignOutButton } from "@/components/SignOutButton";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getAccount } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Onboarding shell: only for signed-in borrowers who haven't finished setting up. */
export default async function SetupLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const account = await getAccount();
  if (account.status === "anonymous") redirect("/signin?next=/onboarding");
  if (account.status === "signed-in" && account.me.onboarding_completed) redirect("/");
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4 sm:px-6">
          <Logo />
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="w-32">
              <SignOutButton />
            </div>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto w-full max-w-xl flex-1 px-4 py-10 outline-none sm:px-6">
        {account.status === "unavailable" ? (
          <p role="alert" className="text-text-muted">
            We can&apos;t reach our service right now. Please refresh this page in a minute.
          </p>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
