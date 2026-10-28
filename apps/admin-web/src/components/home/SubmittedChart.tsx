"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Icon } from "../Icon";

export interface DayCount {
  date: string;
  count: number;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dayLabel(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS[m - 1] ?? ""}`;
}

/** Plain-language summary used as the chart's accessible name. */
export function summarise(days: DayCount[]): string {
  if (days.length === 0) return "No submissions recorded.";
  const total = days.reduce((s, d) => s + d.count, 0);
  const peak = days.reduce((a, b) => (b.count > a.count ? b : a));
  const first = days[0];
  const last = days[days.length - 1];
  const trend = last.count > first.count ? "rising" : last.count < first.count ? "falling" : "flat";
  return `Applications submitted per day, ${dayLabel(first.date)} to ${dayLabel(last.date)}: ${total} in total, highest ${peak.count} on ${dayLabel(peak.date)}, ${trend} overall (${first.count} on the first day, ${last.count} on the last).`;
}

function niceMax(max: number): number {
  if (max <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= max) return m * step;
  return 10 * step;
}

/**
 * Bar chart of submissions per day as inline SVG (no chart library). One series, so no legend; the
 * peak and latest day are labelled directly, hovering a bar shows its value, and a toggle reveals
 * the same numbers as a table (the keyboard and screen-reader path to every value).
 */
export function SubmittedChart({ days }: { days: DayCount[] }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [showTable, setShowTable] = useState(false);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const height = 220;
  const pad = { top: 20, right: 8, bottom: 28, left: 32 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(0, ...days.map((d) => d.count)));
  const slot = days.length ? innerW / days.length : innerW;
  const barW = Math.max(4, Math.min(36, slot - 2)); // ≥ 2px surface gap between bars
  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const ticks = [0, max / 2, max];
  const labelEvery = Math.max(1, Math.ceil(days.length / Math.floor(innerW / 48)));
  const peakIndex = days.reduce((best, d, i) => (d.count > days[best].count ? i : best), 0);
  const labelled = new Set([peakIndex, days.length - 1]);

  return (
    <div>
      <div ref={box} className="relative" onMouseLeave={() => setHover(null)}>
        <svg role="img" aria-label={summarise(days)} width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="block max-w-full overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth={1} />
              <text x={pad.left - 6} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--color-text-muted)" className="tabular-nums">
                {Number.isInteger(t) ? t : t.toFixed(1)}
              </text>
            </g>
          ))}
          {days.map((d, i) => {
            const x = pad.left + i * slot + (slot - barW) / 2;
            const top = y(d.count);
            const h = pad.top + innerH - top;
            const r = Math.min(4, barW / 2, h);
            // Rounded data end, square at the baseline.
            const path = h <= 0 ? "" : `M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${top + h} Z`;
            return (
              <g key={d.date}>
                {path ? <path d={path} fill="var(--chart-bar)" opacity={hover === null || hover === i ? 1 : 0.55} /> : null}
                {/* Hit target taller and wider than the bar. */}
                <rect x={pad.left + i * slot} y={pad.top} width={slot} height={innerH} fill="transparent" onMouseEnter={() => setHover(i)} />
                {labelled.has(i) && d.count > 0 ? (
                  <text x={x + barW / 2} y={top - 6} textAnchor="middle" fontSize={11} fontWeight={600} fill="var(--color-text)" className="tabular-nums">
                    {d.count}
                  </text>
                ) : null}
                {i % labelEvery === 0 ? (
                  <text x={x + barW / 2} y={height - 8} textAnchor="middle" fontSize={11} fill="var(--color-text-muted)">
                    {dayLabel(d.date)}
                  </text>
                ) : null}
              </g>
            );
          })}
          <line x1={pad.left} x2={width - pad.right} y1={pad.top + innerH} y2={pad.top + innerH} stroke="var(--color-text-muted)" strokeWidth={1} />
        </svg>
        {hover !== null && days[hover] ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-button border border-line bg-surface px-3 py-2 text-sm shadow-2"
            style={{ left: Math.min(width - 60, Math.max(60, pad.left + hover * slot + slot / 2)), top: Math.max(0, y(days[hover].count) - 56) }}
          >
            <span className="block text-xs text-text-muted">{dayLabel(days[hover].date)}</span>
            <span className="font-semibold tabular-nums">
              {days[hover].count} submitted
            </span>
          </div>
        ) : null}
      </div>
      <button type="button" className="btn-ghost btn-sm mt-2" aria-expanded={showTable} aria-controls={`${id}-table`} onClick={() => setShowTable((s) => !s)}>
        <Icon name={showTable ? "chart-column" : "table"} size={16} />
        {showTable ? "Hide data table" : "Show data table"}
      </button>
      <div id={`${id}-table`} hidden={!showTable} className="mt-2 max-h-72 overflow-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Applications submitted per day</caption>
          <thead>
            <tr>
              <th scope="col" className="th">Day</th>
              <th scope="col" className="th text-right">Submitted</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date}>
                <th scope="row" className="td text-left font-normal">
                  <time dateTime={d.date}>{dayLabel(d.date)}</time>
                </th>
                <td className="td text-right tabular-nums">{d.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
