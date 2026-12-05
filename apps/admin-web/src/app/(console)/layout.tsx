import { Lock } from "lucide-react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
import { MotionProvider } from "@/components/motion/MotionProvider";
import { AppHeader } from "@/components/shell/AppHeader";
import { AppSidebar } from "@/components/shell/AppSidebar";
import { MeProvider } from "@/components/shell/MeContext";
import { NavCountsProvider } from "@/components/shell/NavCounts";
import { SignOutButton } from "@/components/shell/SignOutButton";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { BRAND } from "@/lib/brand";
import { staffRolesOf } from "@/lib/roles";
import { getAccount } from "@/lib/server/session";
import { SIDEBAR_COOKIE, sidebarOpenFrom } from "@/lib/sidebar";
import { safeNext } from "@/lib/validation";

// Session-dependent: always render per request.
export const dynamic = "force-dynamic";

export default async function ConsoleLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [account, cookieStore, headerList] = await Promise.all([getAccount(), cookies(), headers()]);
  if (account.status === "anonymous") {
    const here = safeNext(headerList.get("x-lw-path"));
    redirect(here === "/" ? "/signin" : `/signin?next=${encodeURIComponent(here)}`);
  }
  if (account.status === "unavailable") {
    return (
      <AuthShell title="Service unavailable">
        <p className="text-muted-foreground">We can&apos;t reach the lending service right now. Nothing has been lost; refresh this page in a minute.</p>
      </AuthShell>
    );
  }
  if (staffRolesOf(account.me.roles).length === 0) return <NotStaff email={account.me.email} />;

  return (
    <MeProvider me={account.me}>
      <NavCountsProvider>
        {/* The sidebar's open state comes from its cookie, so the first paint has the right width. */}
        <SidebarProvider defaultOpen={sidebarOpenFrom(cookieStore.get(SIDEBAR_COOKIE)?.value)} style={{ "--sidebar-width": "280px" } as React.CSSProperties}>
          <AppSidebar />
          {/* The menu and the header stay put; only the page content scrolls (data-scroll-area). */}
          <SidebarInset className="h-svh overflow-hidden bg-background">
            <AppHeader />
            <div data-scroll-area className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth">
              <main id="main" tabIndex={-1} className="w-full max-w-[1288px] px-4 pb-10 pt-8 outline-none md:px-8 lg:px-16">
                <MotionProvider>{children}</MotionProvider>
              </main>
            </div>
          </SidebarInset>
        </SidebarProvider>
      </NavCountsProvider>
    </MeProvider>
  );
}

/** The contract's 403 page: a borrower (or any non-staff account) signed in here by mistake. */
function NotStaff({ email }: { email: string | null }) {
  return (
    <AuthShell
      title={`This portal is for ${BRAND.name} staff`}
      description={
        <>
          {email ? (
            <>
              You&apos;re signed in as <strong className="text-foreground">{email}</strong>, which isn&apos;t a staff account.{" "}
            </>
          ) : null}
          Borrowers manage their loans in the {BRAND.name} app. If you work at {BRAND.name}, ask an admin to invite you.
        </>
      }
    >
      <div className="grid gap-6">
        <span className="flex size-12 items-center justify-center rounded-xl bg-status-warning-bg text-status-warning">
          <Lock aria-hidden="true" className="size-6" />
        </span>
        <SignOutButton />
      </div>
    </AuthShell>
  );
}
