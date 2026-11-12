import type { ReactNode } from "react";

import { Icon, type IconName } from "./Icon";
import { IconTile, type Tone } from "./Stats";

/**
 * A figure on a list page (not a link): tinted icon tile, label, value and an optional hint. It
 * rises in on first paint (`index` staggers a row of cards); reduced motion turns that off.
 * When `onSelect` is given the card is a toggle button (e.g. an overdue bucket filter).
 */
export function MetricCard({
  label,
  value,
  hint,
  icon,
  tone,
  index = 0,
  selected,
  onSelect,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: IconName;
  tone: Tone;
  index?: number;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const body = (
    <>
      <IconTile icon={icon} tone={tone} />
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="text-sm font-semibold text-text-muted">{label}</span>
        <span className="truncate text-xl font-bold tabular-nums text-text">{value}</span>
        {hint ? <span className="text-xs text-text-muted">{hint}</span> : null}
      </span>
      {onSelect ? <Icon name={selected ? "circle-check" : "circle"} size={18} className={selected ? "text-brand-green-text" : "text-text-muted"} /> : null}
    </>
  );
  const frame = `flex min-h-20 w-full items-center gap-3 rounded-[6px] border bg-surface p-4 motion-safe:animate-[lw-pop_.35s_ease-out_both] ${
    selected ? "border-brand-green-text ring-2 ring-brand-green-text/30" : "border-line"
  }`;
  const style = { animationDelay: `${index * 60}ms` };
  if (onSelect) {
    return (
      <button type="button" aria-pressed={!!selected} onClick={onSelect} style={style} className={`${frame} cursor-pointer transition-shadow hover:shadow-2`}>
        {body}
      </button>
    );
  }
  return (
    <div style={style} className={frame}>
      {body}
    </div>
  );
}

export function MetricRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {children}
    </section>
  );
}
