import type {
  ApiErrorBody,
  ApplicationView,
  OfferAcceptanceBody,
  Page,
  PublishedProduct,
  Quote,
  QuoteRequestBody,
  ReasonCode,
  SubmitApplicationBody,
} from "./api-types";

/** Browser-side calls. These hit this app's own /api proxy, never the backend directly. */

export type ApiResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number | undefined; code: string; message: string };

export function describeError(status: number | undefined, body: ApiErrorBody | null): {
  code: string;
  message: string;
} {
  if (status === undefined) {
    return {
      code: "network_error",
      message: "We could not reach the server. Check your connection and try again.",
    };
  }
  const code = body?.error ?? (status === 422 ? "validation_error" : `http_${status}`);
  let detail = "";
  if (typeof body?.detail === "string") {
    detail = body.detail;
  } else if (Array.isArray(body?.detail)) {
    detail = body.detail.map((d) => d.msg).filter(Boolean).join("; ");
  }
  const fallback: Record<number, string> = {
    401: "Your session has ended. Please sign in again.",
    403: "You are not allowed to do that.",
    404: "We could not find that application.",
    409: "This request conflicts with one already in progress. Please try again.",
    422: "Some details were not accepted. Please check the form.",
    502: "The lending service is unavailable right now. Please try again shortly.",
    504: "The lending service is taking too long to answer. Please try again.",
  };
  const base = fallback[status] ?? "Something went wrong. Please try again.";
  return { code, message: detail && status < 500 ? `${base} (${detail})` : base };
}

export async function request<T>(input: string, init?: RequestInit): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(input, { ...init, cache: "no-store" });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    return { ok: false, status: undefined, ...describeError(undefined, null) };
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (response.ok) return { ok: true, status: response.status, data: body as T };
  return {
    ok: false,
    status: response.status,
    ...describeError(response.status, body as ApiErrorBody | null),
  };
}

function postJson(body: unknown, idempotencyKey?: string, signal?: AbortSignal): RequestInit {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  return { method: "POST", headers, body: JSON.stringify(body), signal };
}

export function submitApplication(
  body: SubmitApplicationBody,
  idempotencyKey: string,
): Promise<ApiResult<ApplicationView>> {
  return request<ApplicationView>("/api/loan-applications", postJson(body, idempotencyKey));
}

export function getApplication(id: string): Promise<ApiResult<ApplicationView>> {
  return request<ApplicationView>(`/api/loan-applications/${encodeURIComponent(id)}`);
}

export function listMyApplications(cursor?: string): Promise<ApiResult<Page<ApplicationView>>> {
  const query = new URLSearchParams({ limit: "20" });
  if (cursor) query.set("cursor", cursor);
  return request<Page<ApplicationView>>(`/api/me/loan-applications?${query}`);
}

export function getReasonCodes(): Promise<ApiResult<ReasonCode[]>> {
  return request<ReasonCode[]>("/api/reason-codes");
}

export function getPublishedProducts(): Promise<ApiResult<PublishedProduct[]>> {
  return request<PublishedProduct[]>("/api/loan-products/published");
}

export function getQuote(body: QuoteRequestBody, signal?: AbortSignal): Promise<ApiResult<Quote>> {
  return request<Quote>("/api/quote", postJson(body, undefined, signal));
}

export function acceptOffer(
  id: string,
  body: OfferAcceptanceBody,
  idempotencyKey: string,
): Promise<ApiResult<ApplicationView>> {
  return request<ApplicationView>(
    `/api/loan-applications/${encodeURIComponent(id)}/offer/acceptance`,
    postJson(body, idempotencyKey),
  );
}
