import { redirect } from "next/navigation";
import { AppHeader } from "@/components/shell/AppHeader";
import { BottomTabs } from "@/components/shell/BottomTabs";
import { FocusMemory } from "@/components/shell/FocusMemory";
import { LandingHeader } from "@/components/shell/LandingHeader";
import { PortalChrome } from "@/components/shell/PortalChrome";
import { SideRail } from "@/components/shell/SideRail";
import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";
import { firstName as firstNameOf, initialsOf } from "@/lib/mobile-money";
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
  let displayName = "";
  if (account.status === "signed-in") {
    if (!account.me.onboarding_completed) redirect("/onboarding");
    accountLabel = account.me.display_name ?? account.me.email ?? account.me.id;
    initials = initialsOf(account.me.display_name);
    displayName = account.me.display_name ?? account.me.email ?? "";
  } else if (account.status === "unavailable") {
    return <ServiceUnavailable />;
  } else {
    redirect("/signin");
  }
  return (
    <>
      <PortalChrome
        name={displayName}
        firstName={account.status === "signed-in" ? firstNameOf(account.me.display_name) : ""}
        rail={<SideRail />}
        top={<AppHeader accountLabel={accountLabel} initials={initials} />}
        tabs={<BottomTabs />}
        landingTop={<LandingHeader websiteUrl={process.env.WEBSITE_URL ?? "/"} />}
        footer={
          <footer className="text-xs text-text-muted">
            {BRAND.name} is regulated by the Uganda Microfinance Regulatory Authority (UMRA), licence no.{" "}
            {LEGAL.umraLicence}. We never ask for your Mobile Money PIN.
          </footer>
        }
      >
        {children}
      </PortalChrome>
      {modal}
      <FocusMemory />
    </>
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
