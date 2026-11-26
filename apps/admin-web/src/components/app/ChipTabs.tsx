"use client";

import Link from "next/link";

import { cn } from "@/lib/utils";

export interface ChipTab<V extends string> {
  value: V;
  label: string;
  /** Shown in a small bubble after the label; null while loading. */
  count?: number | string | null;
  /** Opens another page instead of filtering this list ("New requests"). */
  href?: string;
}

/**
 * The v5 list tabs: rounded chips with a count bubble, the picked one filled in the brand colour.
 * They filter the list below; a chip with `href` is a link to another page.
 */
export function ChipTabs<V extends string>({ label, tabs, value, onChange }: { label: string; tabs: ChipTab<V>[]; value: V; onChange: (v: V) => void }) {
  return (
    <div role="group" aria-label={label} className="-mx-1 flex max-w-full gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
      {tabs.map((t) => {
        const on = t.value === value && !t.href;
        const body = (
          <>
            {t.label}
            {t.count !== undefined && t.count !== null ? (
              <span className={cn("rounded-full px-1.5 text-[11px] leading-5 font-semibold tabular-nums", on ? "bg-white/20 text-primary-foreground" : "bg-muted text-muted-foreground")}>
                {typeof t.count === "number" ? t.count.toLocaleString("en-US") : t.count}
              </span>
            ) : null}
          </>
        );
        const cls = cn(
          "inline-flex h-9 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring",
          on ? "bg-primary text-primary-foreground shadow-primary-glow" : "text-muted-foreground hover:bg-muted hover:text-foreground",
        );
        return t.href ? (
          <Link key={t.value} href={t.href} className={cls}>
            {body}
          </Link>
        ) : (
          <button key={t.value} type="button" aria-pressed={on} onClick={() => onChange(t.value)} className={cls}>
            {body}
          </button>
        );
      })}
    </div>
  );
}
