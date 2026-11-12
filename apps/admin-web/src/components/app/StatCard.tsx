import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type StatTone = "default" | "attention" | "calm";

/**
 * One figure with its name, for Home and the top of list pages.
 *
 * - `value` null shows a skeleton while loading; pass "Not available" (or similar) when unknown.
 * - `action` adds one button that opens the list behind the number (Home's "Needs you now").
 * - `tone="attention"` puts a mint edge on the card when the number asks for work; "calm" when
 *   there is nothing to do. Colour is extra: the words say the same.
 */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  action,
  tone = "default",
  size = "default",
  className,
}: {
  label: string;
  value: ReactNode | null;
  hint?: ReactNode;
  icon?: LucideIcon;
  action?: { href: string; label: string };
  tone?: StatTone;
  size?: "default" | "lg";
  className?: string;
}) {
  return (
    <Card
      data-slot="stat-card"
      data-tone={tone}
      className={cn("relative gap-0 p-5 shadow-xs", tone === "attention" && "before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-primary", className)}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-medium text-muted-foreground">{label}</h3>
        {Icon ? <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : null}
      </div>
      <div className={cn("mt-2 font-semibold tracking-tight text-foreground tabular-nums", size === "lg" ? "text-4xl" : "text-2xl")} data-money>
        {value === null ? <Skeleton className={cn("rounded-md", size === "lg" ? "h-10 w-16" : "h-8 w-32")} /> : value}
      </div>
      {hint ? <div className="mt-1 text-sm text-muted-foreground">{hint}</div> : null}
      {action ? (
        <Button asChild variant={tone === "attention" ? "default" : "outline"} className="mt-5 w-full sm:w-auto sm:self-start">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ) : null}
    </Card>
  );
}
