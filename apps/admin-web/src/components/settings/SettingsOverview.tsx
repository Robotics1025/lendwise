"use client";

import { ChartColumn, ChevronRight, History, Package, TrendingUp, UsersRound, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { PageHeader } from "@/components/app/PageHeader";
import { useMe } from "@/components/shell/MeContext";
import { sectionPagesFor } from "@/lib/nav";

/** What each settings page is for, in a sentence, with its icon. */
const ABOUT: Record<string, { icon: LucideIcon; text: string }> = {
  "/settings/products": { icon: Package, text: "Loan products and their terms: amounts, rates, fees. Drafted by one person, published by another." },
  "/settings/limits": { icon: TrendingUp, text: "How much each customer can borrow, level by level, and when a late loan counts as a default." },
  "/settings/staff": { icon: UsersRound, text: "Who can use the console: invite colleagues, change their roles, turn accounts off." },
  "/settings/audit-log": { icon: History, text: "Who did what and when. Entries can't be changed." },
  "/settings/reports": { icon: ChartColumn, text: "The loan book in figures: money lent, still owed, paid back and late." },
};

/** Settings: one card per settings page this person may open. */
export function SettingsOverview() {
  const me = useMe();
  const pages = sectionPagesFor(me.roles, "settings");
  return (
    <>
      <PageHeader title="Settings" description="How LendWise lends, who works here, and the records behind it." />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {pages.map((p) => {
          const about = ABOUT[p.href];
          const Icon = about?.icon ?? Package;
          return (
            <li key={p.href}>
              <Link
                href={p.href}
                className="group flex h-full gap-4 rounded-2xl border border-border bg-card p-5 shadow-soft transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring"
              >
                <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                  <Icon className="size-5" />
                </span>
                <span className="grid min-w-0 flex-1 content-start gap-1">
                  <span className="flex items-center justify-between gap-2 font-semibold text-foreground">
                    {p.label}
                    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </span>
                  {about ? <span className="text-sm text-muted-foreground">{about.text}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
