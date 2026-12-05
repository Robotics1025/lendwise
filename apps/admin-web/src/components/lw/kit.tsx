import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import type { DisplayStatus, PillTone } from "@/lib/display-status";
import { cn } from "@/lib/utils";

/**
 * Building blocks of the "Loan Management System — Admin Dashboard" Figma file: page heading,
 * KPI cards, white panels, status pills and the table look. Colours come from the theme tokens.
 */

/** "Overview" 36 px extra bold with a 14 px line under it. */
export function PageHeading({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-2">
        <h1 className="text-3xl font-extrabold text-foreground lg:text-[36px] lg:leading-[1.2]">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
    </div>
  );
}

/** A white panel with 16 px corners (Figma `--radius-16`). */
export function Panel({ title, action, className, children, labelledBy }: { title?: ReactNode; action?: ReactNode; className?: string; children: ReactNode; labelledBy?: string }) {
  return (
    <section aria-labelledby={title ? labelledBy : undefined} className={cn("rounded-2xl bg-card px-5 py-6", className)}>
      {title ? (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={labelledBy} className="text-base font-semibold text-foreground lg:text-lg">
            {title}
          </h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * "Overview / KPI card": a round icon, the label and a 24 px figure. The first card of a row is
 * filled with the brand colour (`featured`).
 */
export function KpiCard({ icon: Icon, label, value, featured = false, note }: { icon: LucideIcon; label: string; value: string | null; featured?: boolean; note?: ReactNode }) {
  return (
    <div className={cn("lw-rise flex min-h-[145px] flex-col justify-between gap-4 rounded-2xl px-5 py-4", featured ? "bg-primary text-white" : "bg-card")}>
      <span className={cn("flex size-9 items-center justify-center rounded-full", featured ? "bg-[#4944df]" : "bg-background")}>
        <Icon aria-hidden="true" className={cn("size-6", featured ? "text-white" : "text-foreground")} strokeWidth={1.5} />
      </span>
      <div className="grid gap-1">
        <p className={cn("text-sm", featured ? "text-white" : "text-muted-foreground")}>{label}</p>
        {value === null ? (
          <Skeleton className={cn("h-7 w-28", featured && "bg-white/30")} />
        ) : (
          <p className={cn("text-2xl font-bold tabular-nums", featured ? "text-white" : "text-foreground")}>{value}</p>
        )}
        {note ? <p className={cn("text-xs", featured ? "text-white/80" : "text-muted-foreground")}>{note}</p> : null}
      </div>
    </div>
  );
}

const PILL: Record<PillTone, { box: string; dot: string }> = {
  lavender: { box: "bg-[#efedff] text-[#5954ff]", dot: "bg-[#5954ff]" },
  amber: { box: "bg-[#fff4d9] text-[#956400]", dot: "bg-[#e0a100]" },
  green: { box: "bg-[#eaf7ef] text-[#16834a]", dot: "bg-[#16834a]" },
  red: { box: "bg-[#fdecec] text-[#c62828]", dot: "bg-[#c62828]" },
  grey: { box: "bg-[#f3f4f6] text-[#62626f]", dot: "bg-[#9a9aa6]" },
};

/** "Application / Status": a 28 px pill with a dot. */
export function StatusPill({ status, className }: { status: DisplayStatus; className?: string }) {
  const tone = PILL[status.tone];
  return (
    <span className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[0.5px] border-[#ccc] px-2.5 text-xs font-medium", tone.box, className)}>
      <span aria-hidden="true" className={cn("size-2 rounded-full", tone.dot)} />
      {status.label}
    </span>
  );
}

/** A round icon in the brand tint (attention rows, headers). */
export function IconCircle({ icon: Icon, size = "md" }: { icon: LucideIcon; size?: "md" | "lg" }) {
  return (
    <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-background", size === "lg" ? "size-10" : "size-9")}>
      <Icon aria-hidden="true" className="size-6 text-foreground" strokeWidth={1.5} />
    </span>
  );
}

/** Table classes after "Table / Cell": canvas-tinted 52 px header, 56 px white rows. */
export const TABLE = {
  wrap: "overflow-x-auto rounded-xl border border-border",
  table: "w-full min-w-[640px] border-collapse text-left text-sm",
  th: "h-[52px] bg-background px-4 text-sm font-semibold whitespace-nowrap text-muted-foreground",
  td: "h-14 border-t border-border bg-card px-4 text-sm text-foreground",
};

/** "UGX 24.5M": short money for cards. */
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });
export const shortMoney = (amount: string | number, currency = "UGX") => `${currency} ${compact.format(Number(amount) || 0)}`;
/** "1,500,000". */
const grouped = new Intl.NumberFormat("en");
export const plainMoney = (amount: string | number) => grouped.format(Number(amount) || 0);
