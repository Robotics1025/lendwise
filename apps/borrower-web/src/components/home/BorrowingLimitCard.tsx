"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { MoneyText, StatusChip } from "@lendwise/ui";

import type { BorrowingLimit } from "@/lib/api-types";
import { getBorrowingLimit } from "@/lib/client-api";

import { Icon } from "../Icon";

type State =
  | { kind: "loading" }
  | { kind: "empty" }
  /** 503 limit_policy_missing: no limit policy has been published yet. */
  | { kind: "not_set_up" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; limit: BorrowingLimit };

/**
 * "Your borrowing limit" (ADR 0007): the borrower's personal limit, the level ladder with the current
 * level highlighted and the backend's own "how to increase" sentence. Every amount shown is a value
 * from GET /v1/me/borrowing-limit; nothing is calculated here.
 */
export function BorrowingLimitCard({ initial }: { initial?: BorrowingLimit }) {
  const [state, setState] = useState<State>(initial ? { kind: "loaded", limit: initial } : { kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    const result = await getBorrowingLimit();
    if (result.ok) setState({ kind: "loaded", limit: result.data });
    else if (result.status === 404) setState({ kind: "empty" });
    else if (result.code === "limit_policy_missing") setState({ kind: "not_set_up" });
    else setState({ kind: "error", message: result.message });
  }, []);

  useEffect(() => {
    if (!initial) void load();
  }, [initial, load]);

  return (
    <section aria-labelledby="limit-heading" className="card" data-testid="limit-card" aria-busy={state.kind === "loading"}>
      <div className="flex items-start justify-between gap-3">
        <h2 id="limit-heading" className="text-lg font-semibold">
          Your borrowing limit
        </h2>
        {state.kind === "loaded" ? <LimitChip limit={state.limit} /> : null}
      </div>

      {state.kind === "loading" ? (
        <div className="mt-4 space-y-3">
          <p className="sr-only" role="status">
            Loading your borrowing limit…
          </p>
          <div className="h-9 w-1/2 animate-pulse rounded bg-surface-raised" aria-hidden="true" />
          <div className="h-12 animate-pulse rounded bg-surface-raised" aria-hidden="true" />
        </div>
      ) : null}

      {state.kind === "error" ? (
        <div className="alert-error mt-4 space-y-3" role="alert">
          <p>We couldn&apos;t load your borrowing limit. {state.message}</p>
          <button type="button" className="btn-secondary" onClick={() => void load()}>
            <Icon name="refresh-cw" size={18} />
            Try again
          </button>
        </div>
      ) : null}

      {state.kind === "empty" ? (
        <p className="mt-3 text-text-muted">
          Your personal limit appears here once your account is set up for borrowing.
        </p>
      ) : null}

      {state.kind === "not_set_up" ? (
        <p className="mt-3 text-text-muted" data-testid="limit-not-set-up">
          Borrowing limits aren&apos;t set up yet. You can still check what a loan would cost; we&apos;ll show your limit here
          as soon as it&apos;s ready.
        </p>
      ) : null}

      {state.kind === "loaded" ? <LimitBody limit={state.limit} /> : null}
    </section>
  );
}

function LimitChip({ limit }: { limit: BorrowingLimit }) {
  if (limit.status === "frozen") return <StatusChip tone="warning" label="Paused" />;
  if (limit.level !== null && limit.levels.length > 0) {
    return <StatusChip tone="success" label={`Level ${limit.level} of ${limit.levels.length}`} />;
  }
  return null;
}

function LimitBody({ limit }: { limit: BorrowingLimit }) {
  const frozen = limit.status === "frozen";
  const levels = [...limit.levels].sort((a, b) => a.level - b.level);
  return (
    <>
      <p className="mt-3 text-sm text-text-muted">{frozen ? "Your limit" : "You can borrow up to"}</p>
      <p
        className={`text-[2rem] font-bold leading-tight tracking-tight tabular-nums ${frozen ? "text-text-muted" : ""}`}
        data-testid="limit-amount"
      >
        <MoneyText amount={limit.limit} />
      </p>
      {limit.source === "manual" ? (
        <p className="mt-1 text-sm text-text-muted">Set for you by our credit team.</p>
      ) : null}

      {frozen ? (
        <div className="mt-4 rounded-card border border-line bg-surface-raised p-4 text-sm" role="status">
          <p className="flex items-start gap-2 font-semibold">
            <Icon name="info" size={18} className="mt-0.5 shrink-0 text-brand-green-text" />
            New loans are paused for now
          </p>
          <p className="mt-1 text-text-muted">
            This happens when a loan is well past its due date. If you think this is a mistake or you need help with a
            payment plan, we&apos;re here to help.
          </p>
          <Link href="/help#contact" className="link mt-2 inline-flex min-h-11 items-center gap-1 font-semibold">
            Contact Support
            <Icon name="arrow-right" size={18} />
          </Link>
        </div>
      ) : null}

      {levels.length > 0 ? (
        <div className="mt-5">
          <h3 className="sr-only">Limit levels</h3>
          <ol className="flex gap-1.5" aria-label="Limit levels">
            {levels.map((l) => {
              const reached = limit.level !== null && l.level <= limit.level;
              const current = limit.level === l.level;
              return (
                <li
                  key={l.level}
                  aria-current={current ? "step" : undefined}
                  className="min-w-0 flex-1"
                  data-testid={current ? "limit-level-current" : undefined}
                >
                  <span
                    aria-hidden="true"
                    className={`block h-2 rounded-full ${
                      current
                        ? "bg-brand-green-text"
                        : reached
                          ? "bg-brand-mint"
                          : "bg-line"
                    } ${frozen ? "opacity-50" : ""}`}
                  />
                  <span className={`mt-1.5 block text-center text-[0.7rem] leading-tight ${current ? "font-bold text-text" : "text-text-muted"}`}>
                    <span className="sr-only">Level {l.level}: </span>
                    <ShortAmount amount={l.limit} />
                    {current ? <span className="sr-only"> (your level)</span> : null}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      ) : null}

      {limit.how_to_increase ? (
        <p className="mt-4 flex items-start gap-2 rounded-card bg-mint-wash p-3 text-sm" data-testid="limit-how-to">
          <Icon name={frozen ? "info" : "sprout"} size={18} className="mt-0.5 shrink-0 text-brand-green-text" />
          <span>{limit.how_to_increase}</span>
        </p>
      ) : null}
    </>
  );
}

/**
 * A level's amount in compact form for the narrow ladder ("100K", "1M", "2.5M"). Only exact
 * re-writes of the backend's decimal string are allowed: anything that would need rounding is
 * returned as grouped digits instead, so the figure shown always equals the backend's value.
 */
export function shortAmount(amount: string): string {
  const match = /^(\d+)(?:\.0+)?$/.exec(amount.trim());
  if (!match) return amount;
  const digits = match[1]!.replace(/^0+(?=\d)/, "");
  for (const [zeros, suffix] of [[6, "M"], [3, "K"]] as const) {
    if (digits.length <= zeros || (suffix === "K" && digits.length > 6)) continue;
    const whole = digits.slice(0, digits.length - zeros);
    const rest = digits.slice(digits.length - zeros);
    if (/^0+$/.test(rest)) return `${whole}${suffix}`;
    if (/^[1-9]0+$/.test(rest)) return `${whole}.${rest[0]}${suffix}`;
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function ShortAmount({ amount }: { amount: string }) {
  return (
    <>
      <span aria-hidden="true">{shortAmount(amount)}</span>
      <span className="sr-only">
        <MoneyText amount={amount} />
      </span>
    </>
  );
}
