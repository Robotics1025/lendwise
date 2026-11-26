import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Pieces of the side-panel quick views (Figma "Quick view · Customer" / "Quick view · Loan"):
 * a titled header strip, hairline-separated sections, two-up figure tiles and label/value rows.
 * The panel answers who, how much, late or not, and how to reach them; everything else is on the
 * full page behind the footer button.
 */
export function QuickHeader({ label }: { label: string }) {
  return (
    <div className="flex h-16 shrink-0 items-center border-b border-border px-5 pr-14">
      <p className="text-base font-semibold text-foreground">{label}</p>
    </div>
  );
}

export function QuickSection({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("grid gap-3 border-t border-border px-5 py-4 first:border-t-0", className)}>
      {title ? <h3 className="text-sm font-semibold text-foreground">{title}</h3> : null}
      {children}
    </section>
  );
}

export function QuickFigures({ children }: { children: ReactNode }) {
  return <ul className="grid grid-cols-2 gap-3">{children}</ul>;
}

export function QuickFigure({ label, value, hint, danger = false }: { label: string; value: ReactNode; hint?: ReactNode; danger?: boolean }) {
  return (
    <li className={cn("grid content-start gap-1 rounded-xl border p-3.5", danger ? "border-status-danger/25 bg-status-danger-bg" : "border-border bg-muted/40")}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn("text-lg leading-tight font-bold tabular-nums break-words", danger ? "text-status-danger" : "text-foreground")} data-money>
        {value}
      </span>
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </li>
  );
}

export function QuickRows({ rows }: { rows: { icon?: ReactNode; label: string; value: ReactNode; danger?: boolean }[] }) {
  return (
    <dl className="grid gap-2.5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2.5 text-sm">
          <dt className="flex flex-1 items-center gap-2.5 text-muted-foreground">
            {r.icon ? (
              <span aria-hidden="true" className="[&_svg]:size-4">
                {r.icon}
              </span>
            ) : null}
            {r.label}
          </dt>
          <dd className={cn("text-right font-medium tabular-nums", r.danger ? "text-status-danger" : "text-foreground")}>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A bar for how much is paid back. */
export function PaidBar({ share, danger = false }: { share: number; danger?: boolean }) {
  return (
    <div role="img" aria-label={`${share}% paid back`} className="h-2 overflow-hidden rounded-full bg-accent">
      <span className={cn("block h-full rounded-full", danger ? "bg-status-danger" : "bg-primary")} style={{ width: `${share}%` }} />
    </div>
  );
}

export const shareOf = (part: string, whole: string) => (Number(whole) > 0 ? Math.min(100, Math.round((Number(part) / Number(whole)) * 100)) : 0);

/** A phone number staff can dial: not masked (only Operations see whole numbers). */
export const dialable = (phone: string | null | undefined): phone is string => !!phone && !phone.includes("*") && !phone.includes("•") && /\d{6,}/.test(phone.replace(/\D/g, ""));

export function QuickFooter({ children }: { children: ReactNode }) {
  return <div className="mt-auto grid gap-2.5 border-t border-border bg-card px-5 py-4">{children}</div>;
}
