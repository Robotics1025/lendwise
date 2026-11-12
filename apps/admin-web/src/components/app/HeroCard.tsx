import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { BrandMark } from "./BrandMark";

/**
 * The one dark card on a page: deep green with faint diagonal lines and the LendWise mark, for
 * the figure that matters most (Home's "Lent out"). Use at most one per page.
 */
export function HeroCard({
  label,
  value,
  caption,
  footer,
  action,
  className,
}: {
  label: string;
  /** null while loading. */
  value: ReactNode | null;
  caption?: ReactNode;
  /** Small facts along the bottom, e.g. two label/value pairs. */
  footer?: { label: string; value: ReactNode }[];
  action?: { href: string; label: string };
  className?: string;
}) {
  return (
    <section
      data-slot="hero-card"
      aria-label={label}
      className={cn("@container relative isolate flex min-h-56 flex-col overflow-hidden rounded-2xl bg-brand-deep p-6 text-brand-deep-foreground shadow-soft", className)}
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(135deg,var(--brand-deep)_0%,var(--brand-deep-2)_60%,#07213c_100%)]" />
      <svg aria-hidden="true" className="absolute inset-0 -z-10 size-full text-white/[0.06]" preserveAspectRatio="xMidYMid slice" viewBox="0 0 400 240">
        <defs>
          <pattern id="lw-hero-lines" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
            <path d="M0 11h22" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="400" height="240" fill="url(#lw-hero-lines)" />
      </svg>
      <BrandMark tone="green" className="absolute -bottom-14 -right-10 -z-10 size-56 opacity-[0.12]" />
      <div className="flex items-center gap-2">
        <BrandMark tone="green" className="size-6" />
        <h2 className="text-sm font-medium text-white/85">{label}</h2>
      </div>
      <div className="mt-6 whitespace-nowrap text-3xl font-bold tracking-tight tabular-nums @[22rem]:text-4xl" data-money>
        {value === null ? <Skeleton className="h-10 w-56 bg-white/15" /> : value}
      </div>
      {caption ? <p className="mt-2 text-sm text-white/80">{caption}</p> : null}
      <div className="mt-auto flex flex-wrap items-end justify-between gap-4 pt-6">
        {footer?.length ? (
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            {footer.map((f) => (
              <div key={f.label}>
                <dt className="text-xs text-white/75">{f.label}</dt>
                <dd className="text-sm font-semibold tabular-nums">{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <span />
        )}
        {action ? (
          <Button asChild size="sm" className="bg-white text-brand-navy hover:bg-white/90">
            <Link href={action.href}>{action.label}</Link>
          </Button>
        ) : null}
      </div>
    </section>
  );
}
