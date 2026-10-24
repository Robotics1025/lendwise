import type { Metadata } from "next";
import { HomeView } from "@/components/home/HomeView";
import { firstName } from "@/lib/mobile-money";
import { getAccount } from "@/lib/server/session";

export const metadata: Metadata = { title: "Dashboard" };

export default async function HomePage() {
  // The portal layout has already redirected anyone who is not signed in.
  const account = await getAccount();
  const me = account.status === "signed-in" ? account.me : null;
  return (
    <HomeView
      firstName={firstName(me?.display_name ?? null)}
      mobileMoneyNumber={me?.mobile_money_number ?? null}
      identityStatus={me?.identity_status ?? null}
    />
  );
}
