import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { Icon, type IconName } from "./Icon";

/** Building blocks of the Figma "Loan Management System — Admin Dashboard". */

/** "Page heading": 36 px extra bold title, 14 px subtitle, 8 px apart. */
export function PageHeading({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="grid gap-2">
        <h1 className="text-3xl font-extrabold text-ink lg:text-[36px] lg:leading-[1.2]">{title}</h1>
        {description ? <p className="text-sm text-ink-2">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
    </div>
  );
}

/** A white card, 24 px corners and padding. */
export function Card({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  return (
    <section aria-label={label} className={cn("rounded-3xl bg-surface p-6", className)}>
      {children}
    </section>
  );
}

/** "Overview / KPI card": icon circle, label, 24 px figure. The first is brand-filled. */
export function KpiCard({ icon, label, value, featured = false }: { icon: IconName; label: string; value: string | null; featured?: boolean }) {
  return (
    <div className={cn("lw-rise flex min-h-[145px] flex-col justify-between rounded-2xl px-5 py-4", featured ? "bg-brand text-white" : "bg-surface")}>
      <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full", featured ? "bg-brand-hover" : "bg-canvas")}>
        <Icon name={icon} className={featured ? "text-white" : "text-ink"} />
      </span>
      <div className="grid gap-1">
        <p className={cn("text-sm", featured ? "text-white" : "text-ink-2")}>{label}</p>
        {value === null ? <Skeleton className={cn("h-7 w-28", featured && "bg-white/30")} /> : <p className={cn("break-words text-xl font-bold tabular-nums sm:text-2xl", featured ? "text-white" : "text-ink")}>{value}</p>}
      </div>
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("block animate-pulse rounded-md bg-line-soft", className)} />;
}

export type Tone = "lavender" | "amber" | "orange" | "green" | "red" | "grey";
export interface Pill {
  label: string;
  tone: Tone;
}

const PILL: Record<Tone, { box: string; dot: string }> = {
  lavender: { box: "bg-lavender-100 text-brand", dot: "bg-brand" },
  amber: { box: "bg-amber-bg text-amber", dot: "bg-amber-dot" },
  orange: { box: "bg-[#ffeadb] text-[#b8541a]", dot: "bg-[#e5883e]" },
  green: { box: "bg-green-bg text-green", dot: "bg-green" },
  red: { box: "bg-red-bg text-red", dot: "bg-red" },
  grey: { box: "bg-grey-bg text-grey", dot: "bg-grey-dot" },
};

/** "Status" pill: 28 px, a 7 px dot, 12 px medium text. */
export function StatusPill({ status, className }: { status: Pill; className?: string }) {
  const tone = PILL[status.tone];
  return (
    <span className={cn("inline-flex h-7 min-w-[120px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium", tone.box, className)}>
      <span aria-hidden="true" className={cn("size-[7px] rounded-full", tone.dot)} />
      {status.label}
    </span>
  );
}

/** "★ Level 2". */
export function LevelPill({ level }: { level: number }) {
  return (
    <span className="inline-flex h-[26px] items-center gap-1 rounded-full bg-[#fff3cd] px-3 text-[11px] text-[#946200]">
      <span aria-hidden="true" className="text-sm font-medium text-[#b77900]">
        ★
      </span>
      Level {level}
    </span>
  );
}

/** Tab row: 36 px chips, the current one lavender. */
export function Tabs<T extends string>({ label, value, onChange, tabs }: { label: string; value: T; onChange: (v: T) => void; tabs: { value: T; label: string }[] }) {
  return (
    <div role="tablist" aria-label={label} className="flex max-w-full gap-2 overflow-x-auto">
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={cn("flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-5 text-[13px] font-medium", on ? "bg-lavender-100 text-brand" : "text-ink-2 hover:text-ink")}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** A plain lavender avatar circle with a name and a muted id under it. */
const AVATAR_TONES = ["bg-lavender-100 text-brand", "bg-green-bg text-green", "bg-[#fff4dc] text-[#8a5a00]", "bg-[#fde8ec] text-[#c43b49]", "bg-[#e6f2fb] text-[#1d6fa5]"];
const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

/** Initials in a coloured circle; the colour stays the same for the same name. */
export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const tone = AVATAR_TONES[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_TONES.length];
  return (
    <span aria-hidden="true" className={cn("flex shrink-0 items-center justify-center rounded-full font-semibold", tone)} style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {initialsOf(name)}
    </span>
  );
}

export function Person({ name, detail, size = 40 }: { name: string; detail?: ReactNode; size?: number }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <Avatar name={name} size={size} />
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate text-sm font-medium text-ink">{name}</span>
        {detail ? <span className="truncate text-xs text-ink-2">{detail}</span> : null}
      </span>
    </span>
  );
}

/** Thin progress bar. */
export function Bar({ value, className, fill = "bg-brand", track = "bg-lavender-100", label }: { value: number; className?: string; fill?: string; track?: string; label: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <span role="progressbar" aria-label={label} aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} className={cn("block h-1.5 overflow-hidden rounded-full", track, className)}>
      <span className={cn("block h-full rounded-full transition-[width] duration-700", fill)} style={{ width: `${v}%` }} />
    </span>
  );
}

/** Buttons. */
export function Button({ variant = "primary", className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "outline" | "soft" | "danger" }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-12 items-center justify-center gap-2 rounded-xl px-5 text-sm font-medium transition-colors disabled:opacity-50",
        variant === "primary" && "bg-brand text-white hover:bg-brand-hover",
        variant === "outline" && "border border-line bg-surface text-ink hover:bg-canvas",
        variant === "soft" && "bg-lavender-100 text-brand hover:bg-lavender-200",
        variant === "danger" && "bg-red text-white hover:opacity-90",
        className,
      )}
      {...props}
    />
  );
}
