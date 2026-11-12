import type { ReactNode } from "react";

import { formatDateTime } from "@/lib/format";

import { Icon, type IconName } from "./Icon";
import type { Tone } from "./Stats";

export interface TimelineEvent {
  id: string;
  at: string;
  title: ReactNode;
  detail?: ReactNode;
  icon: IconName;
  tone: Tone;
}

const DOT: Record<Tone, string> = {
  good: "bg-tone-good-wash text-tone-good ring-tone-good/40",
  pending: "bg-tone-pending-wash text-tone-pending-icon ring-tone-pending/50",
  problem: "bg-tone-problem-wash text-tone-problem ring-tone-problem/40",
  info: "bg-tone-info-wash text-tone-info ring-tone-info/40",
};

/** Newest-first instants as "a date" ordering helper (unparseable dates sink to the end). */
export function newestFirst<T extends { at: string }>(events: T[]): T[] {
  const t = (iso: string) => {
    const n = new Date(iso).getTime();
    return Number.isNaN(n) ? -Infinity : n;
  };
  return [...events].sort((a, b) => t(b.at) - t(a.at));
}

/**
 * A vertical timeline: an icon dot on a hairline rail, the event and its time. Items fade in one
 * after another (motion-safe only). The caller decides the order.
 */
export function Timeline({ events, label }: { events: TimelineEvent[]; label: string }) {
  return (
    <ol aria-label={label} className="relative space-y-4 before:absolute before:bottom-2 before:left-[1.1rem] before:top-2 before:w-px before:bg-line">
      {events.map((e, i) => (
        <li key={e.id} className="relative flex gap-3 motion-safe:animate-[lw-fade_.3s_ease-out_both]" style={{ animationDelay: `${Math.min(i, 12) * 40}ms` }}>
          <span aria-hidden="true" className={`relative z-10 flex size-9 shrink-0 items-center justify-center rounded-full ring-1 ${DOT[e.tone]}`}>
            <Icon name={e.icon} size={18} />
          </span>
          <div className="min-w-0 flex-1 pt-1">
            <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
              <p className="font-semibold text-text">{e.title}</p>
              <time dateTime={e.at} className="shrink-0 text-xs text-text-muted">
                {formatDateTime(e.at)}
              </time>
            </div>
            {e.detail ? <div className="mt-0.5 text-sm text-text-muted">{e.detail}</div> : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
