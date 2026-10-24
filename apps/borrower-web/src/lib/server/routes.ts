/**
 * Shared shape of the portal's proxy route handlers: same-origin check for writes, sign-in check,
 * Idempotency-Key validation, JSON body check, then a verbatim forward to the contract path.
 */
import { forwardToBackend, isSameOrigin, jsonError, type BackendAuth } from "./backend";
import { getSessionToken } from "./session";

export const IDEMPOTENCY_KEY = /^[\x21-\x7e]{8,128}$/;
export const APPLICATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The backend credentials for this request, or null when the borrower is not signed in. */
export async function getBackendAuth(): Promise<BackendAuth | null> {
  const token = await getSessionToken();
  return token ? { kind: "session", token } : null;
}

export async function proxyGet(path: string, options: { public?: boolean } = {}) {
  const auth = await getBackendAuth();
  if (!auth && !options.public) return jsonError(401, "authentication_required", "Sign in first.");
  return forwardToBackend({ method: "GET", path, auth });
}

interface WriteOptions {
  /** Require a valid Idempotency-Key header (financial commands). */
  idempotent?: boolean;
  /** Allow calls without a session (public quotes). */
  public?: boolean;
  /** Allow an empty body (commands such as "submit" that carry no fields). */
  emptyBody?: boolean;
  method?: "POST" | "PUT";
}

/**
 * The Idempotency-Key to forward: required and validated for idempotent routes; elsewhere a
 * well-formed key the browser sent is passed through (the contract asks every state-changing call
 * to carry one) and a malformed one is dropped. Returns null when a required key is invalid.
 */
function idempotencyKeyOf(request: Request, required: boolean): string | undefined | null {
  const key = request.headers.get("idempotency-key") ?? "";
  if (IDEMPOTENCY_KEY.test(key)) return key;
  return required ? null : undefined;
}

export async function proxyPost(request: Request, path: string, options: WriteOptions = {}) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const auth = await getBackendAuth();
  if (!auth && !options.public) return jsonError(401, "authentication_required", "Sign in first.");

  const idempotencyKey = idempotencyKeyOf(request, options.idempotent ?? false);
  if (idempotencyKey === null) {
    return jsonError(422, "invalid_idempotency_key", "Idempotency-Key must be 8-128 characters.");
  }

  const body = await request.text();
  if (body.trim() === "" && options.emptyBody) {
    return forwardToBackend({ method: options.method ?? "POST", path, auth, idempotencyKey });
  }
  try {
    JSON.parse(body);
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON body.");
  }
  return forwardToBackend({ method: options.method ?? "POST", path, auth, body, idempotencyKey });
}

/** Largest multipart body accepted: the contract's 5 MB image plus room for the form fields. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 + 64 * 1024;

/**
 * Forwards a `multipart/form-data` upload verbatim (same boundary, same bytes). The body is
 * buffered up to MAX_UPLOAD_BYTES so an oversized upload is refused here, before the backend.
 */
export async function proxyMultipart(request: Request, path: string) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const auth = await getBackendAuth();
  if (!auth) return jsonError(401, "authentication_required", "Sign in first.");

  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data;\s*boundary=/i.test(contentType)) {
    return jsonError(415, "unsupported_media_type", "Expected multipart/form-data.");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_UPLOAD_BYTES) return tooLarge();

  const body = await readLimited(request, MAX_UPLOAD_BYTES);
  if (body === null) return tooLarge();

  const idempotencyKey = idempotencyKeyOf(request, false) ?? undefined;
  return forwardToBackend({ method: "POST", path, auth, body, contentType, idempotencyKey, timeoutMs: 60_000 });
}

function tooLarge() {
  return jsonError(413, "file_too_large", "The photo must be 5 MB or smaller.");
}

/** Reads the request body, giving up (null) as soon as it exceeds `limit` bytes. */
async function readLimited(request: Request, limit: number): Promise<ArrayBuffer | null> {
  if (!request.body) return new ArrayBuffer(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}
