"use client";

import { ChartColumn, ChevronDown, ChevronRight, History, Package, ShieldCheck, TrendingUp, UsersRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, type CSSProperties, type ReactNode } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { useMe } from "@/components/shell/MeContext";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { sectionPagesFor } from "@/lib/nav";
import { STAFF_ROLES } from "@/lib/roles";
import { cn } from "@/lib/utils";

import dynamic from "next/dynamic";

import { Skeleton } from "@/components/ui/skeleton";

/** The two open-in-place sections load their code only when Settings is opened. */
function SectionLoading() {
  return (
    <div role="status" className="grid gap-2">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} aria-hidden="true" className="h-14 rounded-xl" />
      ))}
    </div>
  );
}
const StaffManager = dynamic(() => import("@/components/staff/StaffManager").then((m) => m.StaffManager), { loading: SectionLoading });
const RolesMatrix = dynamic(() => import("./RolesMatrix").then((m) => m.RolesMatrix), { loading: SectionLoading });

/** What each settings page is for, in a sentence, with its icon. */
const ABOUT: Record<string, { icon: LucideIcon; text: string }> = {
  "/settings/products": { icon: Package, text: "Loan products and their terms: amounts, rates, fees. Drafted by one person, published by another." },
  "/settings/limits": { icon: TrendingUp, text: "How much each customer can borrow, level by level, and when a late loan counts as a default." },
  "/settings/staff": { icon: UsersRound, text: "Who can use the console: invite colleagues, change their roles, turn accounts off." },
  "/settings/audit-log": { icon: History, text: "Who did what and when. Entries can't be changed." },
  "/settings/reports": { icon: ChartColumn, text: "The loan book in figures: money lent, still owed, paid back and late." },
};

const CARD = "rounded-2xl border border-border bg-card shadow-soft";

function Tile({ icon: Icon, strong }: { icon: LucideIcon; strong?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-11 shrink-0 items-center justify-center rounded-xl transition-colors",
        strong ? "bg-primary text-primary-foreground shadow-primary-glow" : "bg-accent text-accent-foreground",
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

/** A settings page that lives on its own route: the whole card is the link. */
function LinkSection({ href, label, index }: { href: string; label: string; index: number }) {
  const about = ABOUT[href];
  return (
    <li className="lw-rise" style={{ "--i": index } as CSSProperties}>
      <Link
        href={href}
        className={cn(CARD, "group flex items-center gap-4 px-5 py-4 transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring")}
      >
        <Tile icon={about?.icon ?? Package} />
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="font-semibold text-foreground">{label}</span>
          {about ? <span className="text-sm text-muted-foreground">{about.text}</span> : null}
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </Link>
    </li>
  );
}

/** A section that opens in place (accordion card). */
function FoldSection({ id, icon, title, text, badge, index, children }: { id: string; icon: LucideIcon; title: string; text: string; badge?: string; index: number; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <li className="lw-rise" style={{ "--i": index } as CSSProperties}>
      <Collapsible open={open} onOpenChange={setOpen} asChild>
        <section aria-labelledby={`${id}-title`} className={CARD}>
          <h2 id={`${id}-title`}>
            <CollapsibleTrigger className="flex w-full items-center gap-4 rounded-2xl px-5 py-4 text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring">
              <Tile icon={icon} strong={open} />
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="font-semibold text-foreground">{title}</span>
                <span className="text-sm font-normal text-muted-foreground">{text}</span>
              </span>
              {badge ? <span className="hidden rounded-full bg-accent px-2.5 text-[0.7rem] leading-6 font-bold tracking-wide text-accent-foreground uppercase sm:inline">{badge}</span> : null}
              <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 text-muted-foreground transition-transform duration-300", open && "rotate-180")} />
            </CollapsibleTrigger>
          </h2>
          <CollapsibleContent className="border-t border-border p-5">{children}</CollapsibleContent>
        </section>
      </Collapsible>
    </li>
  );
}

/**
 * Settings: one column of cards. Pages with their own screen are links; Staff & access and
 * Roles & permissions open in place.
 */
export function SettingsOverview() {
  const me = useMe();
  const pages = sectionPagesFor(me.roles, "settings");
  const staff = pages.some((p) => p.href === "/settings/staff");
  const first = pages.filter((p) => p.href === "/settings/products" || p.href === "/settings/limits");
  const rest = pages.filter((p) => p.href !== "/settings/staff" && !first.includes(p));
  let i = 0;
  return (
    <>
      <PageHeader title="Settings" description="Loan terms, limits, your team, and what each role is allowed to do." />
      <ul className="grid gap-3.5">
        {first.map((p) => (
          <LinkSection key={p.href} href={p.href} label={p.label} index={i++} />
        ))}
        {staff ? (
          <FoldSection id="staff" icon={UsersRound} title="Staff & access" text="Who can sign in to the console, and their roles." index={i++}>
            <StaffManager embedded />
          </FoldSection>
        ) : null}
        <FoldSection id="roles" icon={ShieldCheck} title="Roles & permissions" text="What each role can see and do." badge={`${STAFF_ROLES.length} roles`} index={i++}>
          <RolesMatrix />
        </FoldSection>
        {rest.map((p) => (
          <LinkSection key={p.href} href={p.href} label={p.label} index={i++} />
        ))}
      </ul>
    </>
  );
}
