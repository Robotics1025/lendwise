import { backendUrl, jsonError } from "@/lib/backend";

/**
 * Browser-facing proxy for POST /v1/loan-quotes. The browser never calls the backend directly and
 * never computes a loan figure: this route validates the shape, forwards it, and maps any outage
 * (network error, 10 s timeout, 5xx) to 502 backend_unavailable so the calculator can keep its
 * last good result.
 */
const TIMEOUT_MS = 10_000;
const UNAVAILABLE = "Couldn't reach the loan service. Try again.";

interface QuoteRequest {
  product_id: string;
  product_version: number;
  amount: string;
  term_months: number;
}

function parse(body: unknown): QuoteRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const ok =
    typeof b.product_id === "string" &&
    /^[A-Za-z0-9_-]{1,64}$/.test(b.product_id) &&
    Number.isInteger(b.product_version) &&
    typeof b.amount === "string" &&
    /^\d{1,12}$/.test(b.amount) &&
    Number.isInteger(b.term_months);
  if (!ok) return null;
  return {
    product_id: b.product_id as string,
    product_version: b.product_version as number,
    amount: b.amount as string,
    term_months: b.term_months as number,
  };
}

export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError(422, "invalid_request", "Send the amount and term as JSON.");
  }
  const quoteRequest = parse(body);
  if (!quoteRequest) {
    return jsonError(422, "invalid_request", "Enter the amount in whole shillings and choose a term.");
  }

  let upstream: Response;
  try {
    upstream = await fetch(backendUrl("/v1/loan-quotes"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(quoteRequest),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return jsonError(502, "backend_unavailable", UNAVAILABLE);
  }
  if (upstream.status >= 500) return jsonError(502, "backend_unavailable", UNAVAILABLE);

  const text = await upstream.text();
  return new Response(text || null, {
    status: upstream.status,
    headers: {
      "Content-Type": upstream.headers.get("Content-Type") ?? "application/json",
      "Cache-Control": "no-store",
    },
  });
}
