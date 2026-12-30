"use client";

import { useState } from "react";

import { usePopover } from "@/components/shell/usePopover";
import { cn } from "@/lib/utils";

import { Icon } from "./Icon";

export interface DateRange {
  from: string; // yyyy-mm-dd
  to: string;
}

const WEEK = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthName = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const key = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const asDate = (k: string) => new Date(`${k}T00:00:00Z`);

export function rangeText(r: DateRange | null): string {
  if (!r) return "All dates";
  if (r.from === r.to) return long.format(asDate(r.from));
  return `${short.format(asDate(r.from))} – ${long.format(asDate(r.to))}`;
}

/** Kampala calendar day of an ISO time. */
export function kampalaDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Kampala" }).format(new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso));
}

export function inRange(iso: string | null | undefined, r: DateRange | null): boolean {
  if (!r) return true;
  if (!iso) return false;
  const d = kampalaDay(iso);
  return d >= r.from && d <= r.to;
}

/** Figma "Date picker / Single" and "/ Range": the "All dates" button and its calendar. */
export function DatePicker({ title, value, onChange }: { title: string; value: DateRange | null; onChange: (r: DateRange | null) => void }) {
  const { open, setOpen, ref } = usePopover();
  const today = kampalaDay(new Date().toISOString());
  const [mode, setMode] = useState<"single" | "range">("range");
  const [draft, setDraft] = useState<{ from: string | null; to: string | null }>({ from: value?.from ?? null, to: value?.to ?? null });
  const [flipUp, setFlipUp] = useState(false);
  const start = asDate(value?.from ?? today);
  const [view, setView] = useState({ y: start.getUTCFullYear(), m: start.getUTCMonth() });

  const days = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
  const lead = (new Date(Date.UTC(view.y, view.m, 1)).getUTCDay() + 6) % 7;
  const shift = (n: number) => setView((v) => ({ y: v.m + n < 0 ? v.y - 1 : v.m + n > 11 ? v.y + 1 : v.y, m: (v.m + n + 12) % 12 }));

  const pick = (k: string) => {
    if (mode === "single") return setDraft({ from: k, to: k });
    if (!draft.from || draft.to) return setDraft({ from: k, to: null });
    setDraft(k < draft.from ? { from: k, to: draft.from } : { from: draft.from, to: k });
  };
  const chosen: DateRange | null = draft.from ? { from: draft.from, to: draft.to ?? draft.from } : null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={(e) => {
          if (!open) {
            const rect = e.currentTarget.getBoundingClientRect();
            const spaceBelow = window.innerHeight - rect.bottom;
            setFlipUp(spaceBelow < 400 && rect.top > spaceBelow);
            setDraft({ from: value?.from ?? null, to: value?.to ?? null });
            setMode(value && value.from === value.to ? "single" : "range");
            const s = asDate(value?.from ?? today);
            setView({ y: s.getUTCFullYear(), m: s.getUTCMonth() });
          }
          setOpen(!open);
        }}
        className="flex h-12 min-w-[164px] items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-[13px] font-medium text-ink"
      >
        <Icon name="calendar" className="size-5" />
        {rangeText(value)}
        <Icon name="arrow-down" className="size-4" />
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label={title}
          className={cn(
            "absolute left-0 z-50 w-[min(310px,calc(100vw-2rem))] rounded-2xl border border-[#e7e5ed] bg-surface p-4 shadow-[0_8px_24px_rgba(0,0,0,0.12)] sm:left-auto sm:right-0",
            flipUp ? "bottom-[56px]" : "top-[56px]",
          )}
        >
          <p className="text-base font-semibold text-ink">{title}</p>
          <div className="mt-3 flex gap-2">
            {(["single", "range"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => {
                  setMode(m);
                  setDraft({ from: null, to: null });
                }}
                className={cn("h-8 rounded-lg px-3 text-xs", mode === m ? "bg-brand text-white" : "border border-line text-ink")}
              >
                {m === "single" ? "Single date" : "Date range"}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between">
            <button type="button" aria-label="Previous month" onClick={() => shift(-1)}>
              <Icon name="arrow-down" className="size-4 rotate-90" />
            </button>
            <span className="text-sm text-ink">{monthName.format(new Date(Date.UTC(view.y, view.m, 1)))}</span>
            <button type="button" aria-label="Next month" onClick={() => shift(1)}>
              <Icon name="arrow-down" className="size-4 -rotate-90" />
            </button>
          </div>
          <div className="mt-2 grid grid-cols-7 gap-y-1 text-center text-xs">
            {WEEK.map((w) => (
              <span key={w} className="py-1 text-ink">
                {w}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={`b${i}`} />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const k = key(view.y, view.m, i + 1);
              const edge = chosen && (k === chosen.from || k === chosen.to);
              const inside = chosen && k > chosen.from && k < chosen.to;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={!!edge}
                  aria-label={long.format(asDate(k))}
                  onClick={() => pick(k)}
                  className={cn("mx-auto flex h-[30px] w-full max-w-10 items-center justify-center rounded-lg", edge ? "bg-brand text-white" : inside ? "bg-[#f5f4ff] text-ink" : "text-ink hover:bg-canvas")}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-ink-2">
            {chosen
              ? mode === "range" && draft.from && !draft.to
                ? `${rangeText(chosen)} — choose an end date`
                : rangeText(chosen)
              : mode === "range"
                ? "Choose a start and end date"
                : "Choose a date"}
          </p>
          <div className="mt-3 flex justify-between">
            <button
              type="button"
              className="h-8 rounded-lg border border-line px-3 text-xs text-ink"
              onClick={() => {
                setDraft({ from: null, to: null });
                onChange(null);
                setOpen(false);
              }}
            >
              Clear
            </button>
            <button
              type="button"
              className="h-8 rounded-lg bg-brand px-3 text-xs text-white"
              onClick={() => {
                onChange(chosen);
                setOpen(false);
              }}
            >
              Apply
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
