import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { AuthCard } from "@/components/auth/AuthCard";
import { Icon } from "@/components/Icon";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { MeProvider } from "@/components/shell/MeContext";
import { NavCountsProvider } from "@/components/shell/NavCounts";
import { Sidebar } from "@/components/shell/Sidebar";
import { SignOutButton } from "@/components/shell/SignOutButton";
import { TopBar } from "@/components/shell/TopBar";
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
  if (account.status === "unavailable") {
    return (
      <AuthCard heading="Service unavailable">
        <p className="text-center text-text-muted">We can&apos;t reach the lending service right now. Nothing has been lost; refresh this page in a minute.</p>
      </AuthCard>
    );
  }
  if (staffRolesOf(account.me.roles).length === 0) return <NotStaff email={account.me.email} />;

  // Navy sidebar (from 1024 px; `--sidebar-w` wide, collapsible), frosted top bar, grey canvas.
  return (
    <MeProvider me={account.me}>
      <MotionProvider>
        <NavCountsProvider>
          <Sidebar />
          <div className="min-h-dvh bg-canvas transition-[padding] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:pl-[var(--sidebar-w)]">
            <TopBar />
            <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 outline-none sm:px-6 lg:px-8 lg:pt-8">
              {children}
            </main>
          </div>
        </NavCountsProvider>
      </MotionProvider>
    </MeProvider>
  );
}

/** The contract's 403 page: a borrower (or any non-staff account) signed in here by mistake. */
function NotStaff({ email }: { email: string | null }) {
  return (
    <AuthCard heading={`This portal is for ${BRAND.name} staff`}>
      <div className="flex flex-col items-center gap-4 text-center">
        <span className="flex size-14 items-center justify-center rounded-[6px] bg-tone-pending-wash text-tone-pending-icon">
          <Icon name="lock" size={28} />
        </span>
        <p className="text-text-muted">
          {email ? (
            <>
              You&apos;re signed in as <strong className="text-text">{email}</strong>, which isn&apos;t a staff account.{" "}
            </>
          ) : null}
          Borrowers manage their loans in the {BRAND.name} app. If you work at {BRAND.name}, ask an admin to invite you.
        </p>
        <div className="w-full">
          <SignOutButton label="Log out" />
        </div>
      </div>
    </AuthCard>
  );
}
