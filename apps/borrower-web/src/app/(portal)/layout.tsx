import { redirect } from "next/navigation";
import { AppHeader } from "@/components/shell/AppHeader";
import { BottomTabs } from "@/components/shell/BottomTabs";
import { SideRail } from "@/components/shell/SideRail";
import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";
import { getDevBorrowerId } from "@/lib/server/dev-auth";

// Session-dependent: always render per request.
export const dynamic = "force-dynamic";

export default async function PortalLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const borrowerId = await getDevBorrowerId();
  if (!borrowerId) redirect("/dev-sign-in");
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader accountLabel={borrowerId} />
      <div className="flex flex-1">
        <SideRail />
        <div className="flex min-w-0 flex-1 flex-col">
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-4xl flex-1 px-4 pb-28 pt-6 outline-none sm:px-6 lg:pb-12 lg:pt-8">
            {children}
          </main>
          <footer className="mx-auto w-full max-w-4xl px-4 pb-28 text-xs text-text-muted sm:px-6 lg:pb-8">
            {BRAND.name} is regulated by the Uganda Microfinance Regulatory Authority (UMRA), licence no.{" "}
            {LEGAL.umraLicence}. We never ask for your Mobile Money PIN.
          </footer>
        </div>
      </div>
      <BottomTabs />
    </div>
  );
}
