/**
 * Shared shape of the portal's proxy route handlers: same-origin check for writes, sign-in check,
 * Idempotency-Key validation, JSON body check, then a verbatim forward to the contract path.
 */
import { forwardToBackend, isSameOrigin, jsonError, type BackendAuth } from "./backend";
import { getDevBorrowerId } from "./dev-auth";

export const IDEMPOTENCY_KEY = /^[\x21-\x7e]{8,128}$/;
export const APPLICATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

/** The backend credentials for this request, or null when the borrower is not signed in. */
export async function getBackendAuth(): Promise<BackendAuth | null> {
  const borrowerId = await getDevBorrowerId();
  return borrowerId ? { kind: "dev", borrowerId } : null;
}

export async function proxyGet(path: string, options: { public?: boolean } = {}) {
  const auth = await getBackendAuth();
  if (!auth && !options.public) return jsonError(401, "authentication_required", "Sign in first.");
  return forwardToBackend({ method: "GET", path, auth });
}

export async function proxyPost(
  request: Request,
  path: string,
  options: { idempotent?: boolean; public?: boolean } = {},
) {
  if (!isSameOrigin(request)) return jsonError(403, "forbidden", "Cross-site request rejected.");
  const auth = await getBackendAuth();
  if (!auth && !options.public) return jsonError(401, "authentication_required", "Sign in first.");

  let idempotencyKey: string | undefined;
  if (options.idempotent) {
    idempotencyKey = request.headers.get("idempotency-key") ?? "";
    if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
      return jsonError(422, "invalid_idempotency_key", "Idempotency-Key must be 8-128 characters.");
    }
  }

  const body = await request.text();
  try {
    JSON.parse(body);
  } catch {
    return jsonError(400, "bad_request", "Expected a JSON body.");
  }
  return forwardToBackend({ method: "POST", path, auth, body, idempotencyKey });
}
