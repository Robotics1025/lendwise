"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import type { PublishedProduct, Quote } from "@zenka/api-types";
import { formatUGX, parseAmountInput } from "@zenka/ui";

import { groupDigits } from "@/lib/format";

import { CostBreakdown } from "./CostBreakdown";

/**
 * Client island over a server-rendered quote. Every figure comes from the backend via /api/quote;
 * this component only collects the amount and term and displays what comes back.
 * Without JavaScript the same markup is a GET form the server re-renders with a fresh quote.
 */
export interface CalculatorProps {
  product: PublishedProduct;
  initialQuote: Quote;
  /** Digits of the amount the initial quote was computed for. */
  initialAmount: string;
  initialMonths: number;
  /** What the person typed (echoed back after a no-JS submit), if different from initialAmount. */
  initialAmountText?: string;
  /** Field error from a no-JS submit (backend 422 detail or local validation). */
  initialError?: string;
  /** Shown when the figures are the placeholder example because the backend was unreachable. */
  notice?: string;
}

const DEBOUNCE_MS = 300;
const UPDATE_FAILED = "Couldn't update — showing your last result. Try again.";
const NOT_WHOLE = "Enter an amount in whole shillings, like 1,000,000.";
const SLIDER_STEP = 50_000;

interface Pending {
  amount: string;
  months: number;
}

export function Calculator({
  product,
  initialQuote,
  initialAmount,
  initialMonths,
  initialAmountText,
  initialError,
  notice,
}: CalculatorProps) {
  const [amountText, setAmountText] = useState(initialAmountText ?? groupDigits(initialAmount));
  const [months, setMonths] = useState(initialMonths);
  const [quote, setQuote] = useState(initialQuote);
  const [fieldError, setFieldError] = useState(initialError ?? "");
  const [updateFailed, setUpdateFailed] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [showNotice, setShowNotice] = useState(Boolean(notice));

  const sequence = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastRequest = useRef<Pending>({ amount: initialAmount, months: initialMonths });

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      sequence.current += 1;
    },
    [],
  );

  async function requestQuote(next: Pending) {
    const id = ++sequence.current;
    lastRequest.current = next;
    setUpdating(true);
    try {
      const response = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: product.product_id,
          product_version: product.version,
          amount: next.amount,
          term_months: next.months,
        }),
      });
      const data: unknown = await response.json().catch(() => null);
      if (id !== sequence.current) return;
      if (response.ok) {
        setQuote(data as Quote);
        setFieldError("");
        setUpdateFailed(false);
        setShowNotice(false);
      } else if (response.status === 422) {
        const detail = (data as { detail?: unknown } | null)?.detail;
        setFieldError(typeof detail === "string" ? detail : NOT_WHOLE);
        setUpdateFailed(false);
      } else {
        setUpdateFailed(true);
      }
    } catch {
      if (id === sequence.current) setUpdateFailed(true);
    } finally {
      if (id === sequence.current) setUpdating(false);
    }
  }

  /** Validates locally (shape only), then schedules a server quote. Range checks are the backend's. */
  function schedule(text: string, term: number, delay = DEBOUNCE_MS) {
    clearTimeout(timer.current);
    sequence.current += 1; // any in-flight response is now stale
    const amount = parseAmountInput(text);
    if (amount === null) {
      setUpdating(false);
      setFieldError(NOT_WHOLE);
      return;
    }
    setFieldError("");
    timer.current = setTimeout(() => void requestQuote({ amount, months: term }), delay);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    schedule(amountText, months, 0);
  }

  const digits = parseAmountInput(amountText);
  const min = Number(product.min_amount);
  const max = Number(product.max_amount);
  const sliderValue = digits === null ? min : Math.min(max, Math.max(min, Number(digits)));
  const terms = Array.from(
    { length: product.max_term_months - product.min_term_months + 1 },
    (_, i) => product.min_term_months + i,
  );
  const describedBy = ["amount-help", fieldError ? "amount-error" : ""].filter(Boolean).join(" ");

  return (
    <div className="grid overflow-hidden rounded-[24px] shadow-3 lg:grid-cols-[1fr_1.05fr]">
      <form method="get" action="/#calculator" onSubmit={onSubmit} className="flex flex-col gap-7 bg-surface p-6 sm:p-9" noValidate>
        <div>
          <label htmlFor="amount" className="block text-lg font-semibold">
            How much do you need?
          </label>
          <div
            className={`mt-3 flex items-center gap-2 rounded-xl border-2 bg-surface px-4 focus-within:border-brand-green-text ${
              fieldError ? "border-danger" : "border-[var(--site-line)]"
            }`}
          >
            <span aria-hidden="true" className="font-semibold text-text-muted">
              UGX
            </span>
            <input
              id="amount"
              name="amount"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              value={amountText}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={describedBy}
              onChange={(e) => {
                setAmountText(e.target.value);
                schedule(e.target.value, months);
              }}
              onBlur={() => {
                if (digits !== null) setAmountText(groupDigits(digits));
              }}
              className="money min-h-14 w-full min-w-0 bg-transparent text-2xl font-semibold outline-none"
            />
          </div>
          <p id="amount-help" className="mt-2 text-sm text-text-muted">
            From {formatUGX(product.min_amount)} to {formatUGX(product.max_amount)}.
          </p>
          <p id="amount-error" aria-live="polite" className="mt-1 text-sm font-medium text-danger">
            {fieldError}
          </p>
          <input
            type="range"
            aria-label="Amount"
            aria-valuetext={formatUGX(String(sliderValue))}
            min={min}
            max={max}
            step={SLIDER_STEP}
            value={sliderValue}
            onChange={(e) => {
              const text = groupDigits(e.target.value);
              setAmountText(text);
              schedule(text, months);
            }}
            className="calc-range mt-3 w-full"
          />
        </div>

        <fieldset>
          <legend className="text-lg font-semibold">Over how many months?</legend>
          <div className="mt-3 grid grid-cols-6 gap-2">
            {terms.map((n) => (
              <label
                key={n}
                className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-button border border-[var(--site-line)] font-semibold text-text transition-colors hover:border-brand-green-text has-[:checked]:border-brand-navy has-[:checked]:bg-brand-navy has-[:checked]:text-white has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)] motion-reduce:transition-none"
              >
                <input
                  type="radio"
                  name="months"
                  value={n}
                  checked={months === n}
                  onChange={() => {
                    setMonths(n);
                    schedule(amountText, n);
                  }}
                  className="sr-only"
                />
                <span className="money">{n}</span>
                <span className="sr-only"> months</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="mt-auto flex flex-col gap-3">
          <button type="submit" className="btn btn-outline self-start">
            Update my cost
          </button>
          <p className="text-sm text-text-muted">
            No personal details needed. Checking your cost is not an application.
          </p>
        </div>
      </form>

      <div className="on-dark calc-result relative bg-brand-navy p-6 text-white sm:p-9">
        <p className="sr-only" aria-live="polite">
          {updating ? "" : `Total you repay ${formatUGX(quote.total_repayable)}`}
        </p>
        {showNotice && notice ? (
          <p className="mb-5 rounded-xl border border-white/15 bg-white/5 p-3 text-sm text-text-on-dark-muted">{notice}</p>
        ) : null}
        {updateFailed ? (
          <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent-coral/60 bg-accent-coral/10 p-3 text-sm">
            <span>{UPDATE_FAILED}</span>
            <button
              type="button"
              onClick={() => void requestQuote(lastRequest.current)}
              className="btn min-h-11 border border-white/40 px-4 py-1.5 text-white hover:bg-white/10"
            >
              Try again
            </button>
          </div>
        ) : null}
        <CostBreakdown quote={quote} updating={updating} />
      </div>
    </div>
  );
}
