import type { Metadata } from "next";

import { HomeView } from "@/components/home/HomeView";
import { getAccount } from "@/lib/server/session";

export const metadata: Metadata = { title: "My Loans" };

/** My Loans: the current application and offer, loan history, the borrowing limit and payout line. */
export default async function LoansPage() {
  const account = await getAccount();
  const me = account.status === "signed-in" ? account.me : null;
  return (
    <HomeView variant="loans" mobileMoneyNumber={me?.mobile_money_number ?? null} identityStatus={null} />
  );
}
