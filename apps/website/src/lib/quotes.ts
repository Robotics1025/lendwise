import "server-only";

import type { PublishedProduct, Quote } from "@zenka/api-types";
import { parseAmountInput } from "@zenka/ui";

import { DEFAULT_AMOUNT, DEFAULT_TERM_MONTHS } from "@/content/pricing";

import { backendUrl } from "./backend";
import { exampleQuote } from "./example-quote";

const SERVER_TIMEOUT_MS = 5_000;
const NOT_WHOLE = "Enter an amount in whole shillings, like 1,000,000.";
export const FALLBACK_NOTICE =
  "Live figures are unavailable right now, so this is our example at the standard rate. Try again shortly.";

type Fetched = { ok: true; quote: Quote } | { ok: false; status: number; detail?: string };

async function fetchQuote(product: PublishedProduct, amount: string, months: number): Promise<Fetched> {
  try {
    const res = await fetch(backendUrl("/v1/loan-quotes"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        product_id: product.product_id,
        product_version: product.version,
        amount,
        term_months: months,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(SERVER_TIMEOUT_MS),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ok: true, quote: data as Quote };
    return { ok: false, status: res.status, detail: typeof data?.detail === "string" ? data.detail : undefined };
  } catch {
    return { ok: false, status: 502 };
  }
}

export interface ServerQuote {
  quote: Quote;
  amount: string;
  months: number;
  amountText?: string;
  error?: string;
  notice?: string;
}

function single(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The quote the calculator renders on the server: the default (UGX 1,000,000 × 6) or whatever a
 * no-JS form submit asked for. A 422 keeps the default figures and returns the backend's detail
 * for the field; an outage falls back to the placeholder example with a notice.
 */
export async function getServerQuote(
  product: PublishedProduct,
  params: { amount?: string | string[]; months?: string | string[] },
): Promise<ServerQuote> {
  const rawAmount = single(params.amount);
  const rawMonths = single(params.months);
  const months = rawMonths && /^\d{1,2}$/.test(rawMonths) ? Number(rawMonths) : DEFAULT_TERM_MONTHS;

  let error: string | undefined;
  if (rawAmount !== undefined) {
    const amount = parseAmountInput(rawAmount);
    if (amount === null) {
      error = NOT_WHOLE;
    } else {
      const result = await fetchQuote(product, amount, months);
      if (result.ok) return { quote: result.quote, amount, months };
      if (result.status === 422) error = result.detail ?? NOT_WHOLE;
    }
  }

  const fallback = await fetchQuote(product, DEFAULT_AMOUNT, DEFAULT_TERM_MONTHS);
  const base = {
    amount: DEFAULT_AMOUNT,
    months: DEFAULT_TERM_MONTHS, // the figures shown are for the default term
    amountText: error ? rawAmount : undefined,
    error,
  };
  if (fallback.ok) return { ...base, quote: fallback.quote };
  return { ...base, quote: exampleQuote(product), notice: FALLBACK_NOTICE };
}
