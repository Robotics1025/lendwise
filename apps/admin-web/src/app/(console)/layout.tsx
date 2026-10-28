import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { Icon } from "@/components/Icon";
import { Logo } from "@/components/Logo";
import { MeProvider } from "@/components/shell/MeContext";
import { Sidebar } from "@/components/shell/Sidebar";
import { SignOutButton } from "@/components/shell/SignOutButton";
import { TopBar } from "@/components/shell/TopBar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BRAND } from "@/lib/brand";
import { staffRolesOf } from "@/lib/roles";
import { getAccount } from "@/lib/server/session";
import { safeNext } from "@/lib/validation";

// Session-dependent: always render per request.
export const dynamic = "force-dynamic";

export default async function ConsoleLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const account = await getAccount();
  if (account.status === "anonymous") {
    const here = safeNext((await headers()).get("x-lw-path"));
    redirect(here === "/" ? "/signin" : `/signin?next=${encodeURIComponent(here)}`);
  }
  if (account.status === "unavailable") return <ServiceUnavailable />;
  if (staffRolesOf(account.me.roles).length === 0) return <NotStaff email={account.me.email} />;

  // Mailtrap-style frame: dark rail and top bar around a rounded content panel. On desktop only
  // the panel scrolls, so the frame stays put.
  return (
    <MeProvider me={account.me}>
      <div className="flex min-h-dvh bg-frame lg:h-dvh lg:overflow-hidden">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <TopBar />
          <div data-console-scroll className="flex flex-1 flex-col bg-surface-raised lg:overflow-y-auto lg:rounded-tl-3xl">
            <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 px-4 pb-16 pt-6 outline-none sm:px-6 lg:px-8 lg:pt-8">
              {children}
            </main>
          </div>
        </div>
      </div>
    </MeProvider>
  );
}

function StandaloneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 px-6 py-12 text-center outline-none">
        {children}
      </main>
    </div>
  );
}

/** The contract's 403 page: a borrower (or any non-staff account) signed in here by mistake. */
function NotStaff({ email }: { email: string | null }) {
  return (
    <StandaloneFrame>
      <span className="mx-auto flex size-16 items-center justify-center rounded-full bg-coral-wash">
        <Icon name="lock" size={30} />
      </span>
      <h1 className="text-2xl font-bold tracking-tight">This portal is for {BRAND.name} staff</h1>
      <p className="text-text-muted">
        {email ? (
          <>
            You&apos;re signed in as <strong className="text-text">{email}</strong>, which isn&apos;t a staff account.{" "}
          </>
        ) : null}
        Borrowers manage their loans in the {BRAND.name} app. If you work at {BRAND.name}, ask an admin to invite you.
      </p>
      <div className="mx-auto w-full max-w-xs">
        <SignOutButton label="Log out" />
      </div>
    </StandaloneFrame>
  );
}

function ServiceUnavailable() {
  return (
    <StandaloneFrame>
      <h1 className="text-2xl font-bold">We can&apos;t reach the lending service</h1>
      <p className="text-text-muted">Nothing has been lost. Refresh this page in a minute.</p>
    </StandaloneFrame>
  );
}
