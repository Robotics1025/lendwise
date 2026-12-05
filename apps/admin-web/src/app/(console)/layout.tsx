import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { Flash } from "@/components/shell/Flash";
import { MeProvider } from "@/components/shell/MeContext";
import { Shell } from "@/components/shell/Shell";
import { staffRolesOf } from "@/lib/roles";
import { getAccount } from "@/lib/server/session";
import { safeNext } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function ConsoleLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [account, headerList] = await Promise.all([getAccount(), headers()]);
  if (account.status === "anonymous") {
    const here = safeNext(headerList.get("x-lw-path"));
    redirect(here === "/" ? "/signin" : `/signin?next=${encodeURIComponent(here)}`);
  }
  if (account.status === "unavailable") {
    return (
      <main className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="max-w-md rounded-2xl bg-surface px-6 py-8">
          <h1 className="text-2xl font-bold text-ink">Service unavailable</h1>
          <p className="mt-2 text-sm text-ink-2">We can&apos;t reach the lending service right now. Refresh this page in a minute.</p>
        </div>
      </main>
    );
  }
  if (staffRolesOf(account.me.roles).length === 0) redirect("/signin?not_staff=1");
  return (
    <MeProvider me={account.me}>
      <Flash />
      <Shell>{children}</Shell>
    </MeProvider>
  );
}
