"use client";

import { useEffect, useRef, useState } from "react";

import type { PublishedProduct, Quote } from "./api-types";
import { getQuote } from "./client-api";

export const QUOTE_DEBOUNCE_MS = 400;

export type QuoteState =
  | { kind: "idle" }
  | { kind: "loading"; previous: Quote | null }
  | { kind: "ready"; quote: Quote }
  /** `unavailable`: the product version is gone (404) — the borrower must pick again. */
  | { kind: "error"; message: string; unavailable: boolean; previous: Quote | null; code?: string };

export interface QuoteInput {
  product: PublishedProduct;
  amount: string;
  term: number;
}

/**
 * Live, server-computed quote for valid inputs. Waits until typing pauses (400 ms), cancels any
 * request that is out of date, and never computes a price in the browser.
 */
export function useQuote(input: QuoteInput | null): { state: QuoteState; retry: () => void } {
  const [state, setState] = useState<QuoteState>({ kind: "idle" });
  const [attempt, setAttempt] = useState(0);
  const lastQuote = useRef<Quote | null>(null);
  const key = input ? `${input.product.product_id}@${input.product.version}|${input.amount}|${input.term}` : null;

  useEffect(() => {
    if (!input || key === null) {
      setState({ kind: "idle" });
      return;
    }
    const controller = new AbortController();
    setState({ kind: "loading", previous: lastQuote.current });
    const timer = setTimeout(async () => {
      try {
        const result = await getQuote(
          {
            product_id: input.product.product_id,
            product_version: input.product.version,
            amount: input.amount,
            term: input.term,
            term_unit: input.product.term_unit,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (result.ok) {
          lastQuote.current = result.data;
          setState({ kind: "ready", quote: result.data });
        } else {
          const unavailable = result.status === 404;
          setState({
            kind: "error",
            unavailable,
            previous: null,
            code: result.code,
            message: unavailable
              ? "This loan is no longer open for applications. Please choose again."
              : result.code === "term_not_allowed"
                ? "That term isn't available for this loan. Please choose one of the terms shown."
                : result.status === undefined || (result.status ?? 0) >= 500
                  ? "We couldn't get a price just now. Check your connection and try again."
                  : result.message,
          });
        }
      } catch {
        // Aborted: a newer request has replaced this one.
      }
    }, QUOTE_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `key` captures every input that changes the price; `attempt` re-runs after "Try again".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  return { state, retry: () => setAttempt((a) => a + 1) };
}
