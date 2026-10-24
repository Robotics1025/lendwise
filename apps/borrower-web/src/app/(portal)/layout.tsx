import { redirect } from "next/navigation";
import { AppHeader } from "@/components/shell/AppHeader";
import { BottomTabs } from "@/components/shell/BottomTabs";
import { FocusMemory } from "@/components/shell/FocusMemory";
import { SideRail } from "@/components/shell/SideRail";
import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";
import { initialsOf } from "@/lib/mobile-money";
import { getAccount } from "@/lib/server/session";

// Session-dependent: always render per request.
export const dynamic = "force-dynamic";

export default async function PortalLayout({
  children,
  modal,
}: Readonly<{
  children: React.ReactNode;
  /** @modal parallel slot: the apply overlay (app/(portal)/@modal). */
  modal: React.ReactNode;
}>) {
  const account = await getAccount();
  let accountLabel: string;
  let initials = "";
  if (account.status === "signed-in") {
    if (!account.me.onboarding_completed) redirect("/onboarding");
    accountLabel = account.me.display_name ?? account.me.email ?? account.me.id;
    initials = initialsOf(account.me.display_name);
  } else if (account.status === "unavailable") {
    return <ServiceUnavailable />;
  } else {
    redirect("/signin");
  }
  // Mailtrap-style frame: dark rail and top bar around a rounded content panel. On desktop only the
  // panel scrolls, so the frame stays put.
  return (
    <div className="flex min-h-dvh bg-frame lg:h-dvh lg:overflow-hidden">
      <SideRail />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader accountLabel={accountLabel} initials={initials} />
        <div data-portal-scroll className="flex flex-1 flex-col bg-surface-raised lg:overflow-y-auto lg:rounded-tl-3xl">
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 outline-none sm:px-6 lg:px-8 lg:pb-12 lg:pt-8">
            {children}
          </main>
          <footer className="mx-auto w-full max-w-6xl px-4 pb-28 text-xs text-text-muted sm:px-6 lg:px-8 lg:pb-8">
            {BRAND.name} is regulated by the Uganda Microfinance Regulatory Authority (UMRA), licence no.{" "}
            {LEGAL.umraLicence}. We never ask for your Mobile Money PIN.
          </footer>
        </div>
      </div>
      <BottomTabs />
      {modal}
      <FocusMemory />
    </div>
  );
}

function ServiceUnavailable() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">We can&apos;t reach our service right now</h1>
      <p className="text-text-muted">Your account and applications are safe. Please refresh this page in a minute.</p>
    </main>
  );
}
