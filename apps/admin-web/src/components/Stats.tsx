import Link from "next/link";
import type { ReactNode } from "react";

import { Icon, type IconName } from "./Icon";

/** Meaning of a figure; drives the card border and the icon tile (tokens in globals.css). */
export type Tone = "good" | "pending" | "problem" | "info";

const TILE: Record<Tone, string> = {
  good: "bg-tone-good-wash text-tone-good",
  pending: "bg-tone-pending-wash text-tone-pending-icon",
  problem: "bg-tone-problem-wash text-tone-problem",
  info: "bg-tone-info-wash text-tone-info",
};
const BORDER: Record<Tone, string> = {
  good: "border-tone-good",
  pending: "border-tone-pending",
  problem: "border-tone-problem",
  info: "border-tone-info",
};

/** Tinted square tile behind an icon; decorative, the text beside it carries the meaning. */
export function IconTile({ icon, tone, size = "md" }: { icon: IconName; tone: Tone; size?: "md" | "lg" }) {
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-[6px] ${TILE[tone]} ${size === "lg" ? "size-14" : "size-12"}`}>
      <Icon name={icon} size={size === "lg" ? 26 : 22} />
    </span>
  );
}

/** "Not enough data yet" when the backend returns null. */
function Value({ value, unit }: { value: ReactNode | null; unit?: string }) {
  if (value === null) return <span className="text-base font-semibold text-text-muted">Not enough data yet</span>;
  return (
    <span className="text-[1.6rem] font-bold leading-tight tabular-nums">
      {value}
      {unit ? <span className="ml-1 text-base font-semibold text-text-muted">{unit}</span> : null}
    </span>
  );
}

/** KPI card: the whole card is one link (icon tile, label, big number, chevron). */
export function StatCard({ href, label, value, unit, icon, tone, hint }: { href: string; label: string; value: ReactNode | null; unit?: string; icon: IconName; tone: Tone; hint?: string }) {
  return (
    <Link
      href={href}
      className={`group flex min-h-24 items-center gap-4 rounded-[6px] border bg-surface p-4 text-text transition-shadow hover:shadow-2 sm:p-5 ${BORDER[tone]}`}
    >
      <IconTile icon={icon} tone={tone} size="lg" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm font-semibold">{label}</span>
        <Value value={value} unit={unit} />
        {hint ? <span className="text-xs text-text-muted">{hint}</span> : null}
      </span>
      <Icon name="chevron-right" size={20} className="shrink-0 text-text-muted transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

export interface StatRowDef {
  href: string;
  label: string;
  value: ReactNode | null;
  unit?: string;
  icon: IconName;
  tone: Tone;
}

/** Section card: a title and a 2x2 grid of linked stat rows separated by hairlines. */
export function SectionCard({ title, rows, action }: { title: string; rows: StatRowDef[]; action?: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-[6px] border border-line bg-surface p-4 text-text sm:p-5">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      <ul className="grid sm:grid-cols-2">
        {rows.map((row, i) => (
          <li key={row.label} className={`border-line ${i > 0 ? "border-t" : ""} ${i === 1 ? "sm:border-t-0 sm:border-l" : ""} ${i === 3 ? "sm:border-l" : ""}`}>
            <Link href={row.href} className="group flex min-h-20 items-center gap-4 px-1 py-3 text-text hover:bg-surface-raised sm:px-3">
              <IconTile icon={row.icon} tone={row.tone} />
              <span className="flex min-w-0 flex-1 flex-col">
                {row.value === null ? (
                  <span className="font-semibold text-text-muted">Not enough data yet</span>
                ) : (
                  <span className="text-lg font-semibold text-text tabular-nums">
                    {row.value}
                    {row.unit ? <span className="ml-1 text-sm text-text-muted">{row.unit}</span> : null}
                  </span>
                )}
                <span className="text-sm text-text-muted">{row.label}</span>
              </span>
              <Icon name="chevron-right" size={18} className="shrink-0 text-text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export type BlockColour = "navy" | "green" | "coral" | "blue";
const BLOCK: Record<BlockColour, string> = {
  navy: "bg-[var(--block-navy)]",
  green: "bg-[var(--block-green)]",
  coral: "bg-[var(--block-coral)]",
  blue: "bg-[var(--block-blue)]",
};

/** Solid stat block for detail pages: label and value on the left, icon panel on the right. */
export function StatBlock({ label, value, icon, colour }: { label: string; value: ReactNode; icon: IconName; colour: BlockColour }) {
  return (
    <div className={`flex min-h-[5.5rem] overflow-hidden rounded-[6px] text-white ${BLOCK[colour]}`}>
      <div className="flex min-w-0 flex-1 flex-col justify-center px-4 py-3">
        <span className="text-sm font-medium text-white/90">{label}</span>
        <span className="truncate text-xl font-bold tabular-nums">{value}</span>
      </div>
      <span aria-hidden="true" className="flex w-16 shrink-0 items-center justify-center bg-white/12">
        <Icon name={icon} size={26} />
      </span>
    </div>
  );
}

export function StatBlocks({ children, label, columns = 4 }: { children: ReactNode; label: string; columns?: 4 | 5 }) {
  return (
    <section aria-label={label} className={`grid gap-4 sm:grid-cols-2 ${columns === 5 ? "lg:grid-cols-3 2xl:grid-cols-5" : "xl:grid-cols-4"}`}>
      {children}
    </section>
  );
}
