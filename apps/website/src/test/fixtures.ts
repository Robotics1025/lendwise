import type { Quote } from "@zenka/api-types";

import { FALLBACK_PRODUCT } from "@/content/pricing";
import { exampleQuote } from "@/lib/example-quote";

export const PRODUCT = FALLBACK_PRODUCT;

/** Pinned: UGX 1,000,000 × 6 months → total 1,089,300, instalments 181,550. */
export const QUOTE_1M_6: Quote = exampleQuote(PRODUCT, new Date("2026-10-24T09:00:00Z"));

export const QUOTE_2M_12: Quote = {
  ...QUOTE_1M_6,
  principal: "2000000",
  amount_received: "2000000",
  total_interest: "339690",
  total_repayable: "2339690",
  total_cost_of_credit: "339690",
  instalments: Array.from({ length: 12 }, (_, i) => ({
    number: i + 1,
    due_date: `2027-${String(((10 + i) % 12) + 1).padStart(2, "0")}-24`,
    principal: "0",
    interest: "0",
    amount: i === 11 ? "194965" : "194975",
  })),
};

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
