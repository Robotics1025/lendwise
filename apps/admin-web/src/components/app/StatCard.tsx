import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import type { StatusTone } from "./StatusBadge";

export type StatTone = "default" | "attention" | "calm";

const BADGE: Record<StatusTone, string> = {
  success: "bg-status-success-bg text-status-success",
  warning: "bg-status-warning-bg text-status-warning",
  danger: "bg-status-danger-bg text-status-danger",
  info: "bg-status-info-bg text-status-info",
  neutral: "bg-status-neutral-bg text-status-neutral",
};

/**
 * One figure with its name: a small grey label, the number in bold, an optional small badge at the
 * top right ("56% of lent", "+3 today") and an optional line under it.
 *
 * - `value` null shows a skeleton while loading; pass "Not available" (or similar) when unknown.
 * - `action` adds one button that opens the list behind the number.
 * - `tone="attention"` marks a number that asks for work (a mint edge); colour is extra, the
 *   words say the same.
 * - Never invent a change badge: only show one the data supports.
 */
const TILE: Record<StatTile, string> = {
  purple: "bg-tile-purple",
  green: "bg-tile-green",
  teal: "bg-tile-teal",
  amber: "bg-tile-amber",
  sky: "bg-tile-sky",
  rose: "bg-tile-rose",
};

export type StatTile = "purple" | "green" | "teal" | "amber" | "sky" | "rose";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  tile = "purple",
  badge,
  action,
  footer,
  tone = "default",
  size = "default",
  index = 0,
  className,
}: {
  label: string;
  value: ReactNode | null;
  hint?: ReactNode;
  icon?: LucideIcon;
  /** Colour of the square behind the icon (white glyph). */
  tile?: StatTile;
  badge?: { text: string; tone: StatusTone };
  action?: { href: string; label: string };
  /** Extra row at the bottom: a progress bar, small split tiles, an avatar stack. */
  footer?: ReactNode;
  tone?: StatTone;
  size?: "default" | "lg";
  /** Position in a row; staggers the entrance animation. */
  index?: number;
  className?: string;
}) {
  return (
    <Card
      data-slot="stat-card"
      data-tone={tone}
      style={{ ["--i" as string]: index }}
      className={cn("lw-rise lw-card-hover @container relative gap-0 p-5", tone === "attention" && "before:absolute before:inset-y-4 before:left-0 before:w-1 before:rounded-r-full before:bg-primary", className)}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 truncate pt-0.5 text-sm font-medium text-foreground">{label}</h3>
        {Icon ? (
          <span aria-hidden="true" className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl text-white", TILE[tile])}>
            <Icon className="size-5" />
          </span>
        ) : null}
      </div>
      <div className={cn("-mt-2 font-bold tracking-tight text-foreground tabular-nums", size === "lg" ? "text-4xl" : "text-xl whitespace-nowrap @[13rem]:text-2xl", !Icon && "mt-2")} data-money>
        {value === null ? <Skeleton className={cn("rounded-md", size === "lg" ? "h-10 w-16" : "h-8 w-32")} /> : value}
      </div>
      {badge || hint ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {badge ? <span className={cn("shrink-0 rounded-full border border-current/15 px-2.5 py-0.5 text-xs font-semibold tabular-nums", BADGE[badge.tone])}>{badge.text}</span> : null}
          {hint ? <span className="min-w-0">{hint}</span> : null}
        </div>
      ) : null}
      {footer ? <div className="mt-4">{footer}</div> : null}
      {action ? (
        <Button asChild variant={tone === "attention" ? "default" : "outline"} size="sm" className="mt-4 w-full sm:w-auto sm:self-start">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ) : null}
    </Card>
  );
}

/** A thin progress bar for a StatCard footer: "Target UGX 15M · 85%". */
export function StatProgress({ label, value, max }: { label: string; value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs text-muted-foreground">
        <span>{label}</span>
        <span className="font-semibold text-foreground tabular-nums">{pct}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="presentation">
        <div className="lw-grow-x h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Small coloured split tiles for a StatCard footer: On time / Late / Default. */
export function StatSplit({ parts }: { parts: { label: string; value: string; tone: StatusTone }[] }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {parts.map((p) => (
        <div key={p.label} className={cn("rounded-lg px-2 py-1.5 text-center", BADGE[p.tone])}>
          <div className="text-[0.7rem] font-medium">{p.label}</div>
          <div className="text-sm font-bold tabular-nums">{p.value}</div>
        </div>
      ))}
    </div>
  );
}
