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
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  badge,
  action,
  tone = "default",
  size = "default",
  className,
}: {
  label: string;
  value: ReactNode | null;
  hint?: ReactNode;
  icon?: LucideIcon;
  badge?: { text: string; tone: StatusTone };
  action?: { href: string; label: string };
  tone?: StatTone;
  size?: "default" | "lg";
  className?: string;
}) {
  return (
    <Card
      data-slot="stat-card"
      data-tone={tone}
      className={cn("@container relative gap-0 p-5", tone === "attention" && "before:absolute before:inset-y-4 before:left-0 before:w-1 before:rounded-r-full before:bg-primary", className)}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {Icon ? (
            <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
              <Icon className="size-4" />
            </span>
          ) : null}
          <h3 className="truncate text-sm font-medium text-muted-foreground">{label}</h3>
        </div>
        {badge ? <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", BADGE[badge.tone])}>{badge.text}</span> : null}
      </div>
      <div className={cn("mt-3 font-bold tracking-tight text-foreground tabular-nums", size === "lg" ? "text-4xl" : "text-xl whitespace-nowrap @[13rem]:text-2xl")} data-money>
        {value === null ? <Skeleton className={cn("rounded-md", size === "lg" ? "h-10 w-16" : "h-8 w-32")} /> : value}
      </div>
      {hint ? <div className="mt-1 text-sm text-muted-foreground">{hint}</div> : null}
      {action ? (
        <Button asChild variant={tone === "attention" ? "default" : "outline"} size="sm" className="mt-4 w-full sm:w-auto sm:self-start">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ) : null}
    </Card>
  );
}
