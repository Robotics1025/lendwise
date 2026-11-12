import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * One piece of work as a compact card: a title, its reference and date in grey, the amount in
 * bold and a status pill. The whole card is one link to the record.
 *
 *   Salary advance
 *   app-1002, 11 Nov 2026
 *   UGX 2,500,000      [Being reviewed]
 */
export function WorkCard({ href, title, reference, date, amount, status, className }: { href: string; title: string; reference: string; date: string; amount?: ReactNode; status: ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      data-slot="work-card"
      className={cn(
        "group grid gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft transition-colors hover:border-primary/60 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
        className,
      )}
    >
      <span className="min-w-0">
        <span className="block truncate font-semibold text-foreground">{title}</span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          {reference}, {date}
        </span>
      </span>
      <span className="flex flex-wrap items-center justify-between gap-2">
        {amount ? <span className="text-lg font-bold tracking-tight text-foreground tabular-nums">{amount}</span> : <span />}
        {status}
      </span>
    </Link>
  );
}
