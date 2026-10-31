// Test-only stand-in for the FastAPI backend (docs/api/mvp-contract.md): accounts, identity
// verification, published products, quotes and applications. Server-rendered pages call /v1/me,
// so browser-side mocks are not enough. Numbers here are fixtures, not lending policy.
import http from "node:http";

const PORT = Number(process.env.MOCK_BACKEND_PORT ?? 8799);
export const TOKENS = {
  ready: "e2e-borrower-session-token",
  unverified: "e2e-unverified-session-token",
  /** An onboarded, verified borrower whose borrowing is frozen (ADR 0007). */
  frozen: "e2e-frozen-session-token",
};
// Every login/verify for a new borrower gets its own session, so parallel test projects never share
// onboarding or identity state.
const known = new Set(Object.values(TOKENS));
const onboarded = new Set(Object.values(TOKENS));
const identities = new Map();
const applications = new Map();
let counter = 0;
function freshToken() {
  const token = `e2e-fresh-session-${Date.now()}-${++counter}`;
  known.add(token);
  return token;
}

function identityOf(token) {
  if (!identities.has(token)) {
    identities.set(token, {
      status: token === TOKENS.ready || token === TOKENS.frozen ? "verified" : "not_started",
      details: null,
      documents: [],
      submitted_at: null,
    });
  }
  return identities.get(token);
}

function identityView(token) {
  const id = identityOf(token);
  return {
    status: id.status,
    nin_masked: id.details ? `${id.details.nin.slice(0, 2)}${"•".repeat(9)}${id.details.nin.slice(-3)}` : null,
    card_number_masked: id.details ? `•••••${id.details.card_number.slice(-4)}` : null,
    date_of_birth: id.details?.date_of_birth ?? null,
    documents: id.documents,
    selfie_required: false,
    submitted_at: id.submitted_at,
    decided_at: null,
    rejection_reason: null,
  };
}

const me = (token) => ({
  id: token === TOKENS.ready ? "acc-ready" : "acc-fresh",
  roles: ["borrower"],
  email: token === TOKENS.ready ? "sarah@example.com" : "jane@example.com",
  email_verified: true,
  display_name: token === TOKENS.ready ? "Sarah Namutebi" : token === TOKENS.unverified ? "Peter Okello" : null,
  mobile_money_number: token === TOKENS.ready || token === TOKENS.unverified ? "256772123456" : null,
  onboarding_completed: onboarded.has(token),
  identity_status: identityOf(token).status,
});
const session = (token) => ({ token, expires_at: new Date(Date.now() + 864e5).toISOString(), me: me(token) });

// Placeholder seed products from the contract (not approved pricing).
const PRODUCTS = [
  {
    product_id: "quick-loan",
    version: 1,
    currency: "UGX",
    min_amount: "50000",
    max_amount: "2000000",
    term_unit: "day",
    allowed_terms: [7, 14, 30],
    repayment_style: "single",
    monthly_interest_rate: "2.5",
    annual_interest_rate: "30",
    interest_basis: "flat",
    fees: [{ name: "Service fee", kind: "fixed", value: "2000" }],
    published_at: "2026-10-01T06:00:00Z",
  },
  {
    product_id: "personal-loan",
    version: 3,
    currency: "UGX",
    min_amount: "100000",
    max_amount: "5000000",
    term_unit: "month",
    allowed_terms: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    repayment_style: "monthly_instalments",
    monthly_interest_rate: "2.5",
    annual_interest_rate: "30",
    interest_basis: "flat",
    fees: [{ name: "Arrangement fee", kind: "percentage", value: "1" }],
    published_at: "2026-10-01T06:00:00Z",
  },
];

// Seed limit policy levels (placeholder, needs client approval).
const LEVELS = ["100000", "200000", "400000", "700000", "1000000", "2000000"].map((limit, i) => ({ level: i + 1, limit }));

function borrowingLimit(token) {
  const frozen = token === TOKENS.frozen;
  const level = frozen ? 1 : 5;
  const next = LEVELS[level] ?? null;
  return {
    borrower_id: me(token).id,
    currency: "UGX",
    limit: LEVELS[level - 1].limit,
    level,
    status: frozen ? "frozen" : "active",
    source: "policy",
    levels: LEVELS,
    next_limit: next ? next.limit : null,
    how_to_increase: frozen
      ? "Repay your overdue loan in full to borrow again."
      : next
        ? `Repay on time to unlock UGX ${Number(next.limit).toLocaleString("en-US")}`
        : null,
    updated_at: "2026-10-20T08:00:00Z",
  };
}

const QUOTE_DATE = "2026-10-28";

function addMonths(iso, months) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + months, d));
  return date.toISOString().slice(0, 10);
}

function addDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function feesFor(product, principal) {
  return product.fees.map((f) => ({
    name: f.name,
    amount:
      f.kind === "fixed"
        ? f.value
        : ((principal * BigInt(Math.round(Number(f.value) * 100))) / 10000n).toString(),
  }));
}

/**
 * A deterministic flat-rate quote. The real backend prices from approved product versions. Day
 * products: interest = principal × monthly rate × days / 30, repaid in one payment `term` days out.
 */
function quoteFor(product, amount, term) {
  const principal = BigInt(amount);
  const rateBp = BigInt(Math.round(Number(product.monthly_interest_rate) * 100));
  const days = product.term_unit === "day";
  const interest = days ? (principal * rateBp * BigInt(term)) / (10000n * 30n) : (principal * rateBp * BigInt(term)) / 10000n;
  const fees = feesFor(product, principal);
  const feeTotal = fees.reduce((sum, f) => sum + BigInt(f.amount), 0n);
  const total = principal + interest;
  const count = product.repayment_style === "single" ? 1 : term;
  const each = total / BigInt(count);
  const instalments = [];
  let paidPrincipal = 0n;
  let paidInterest = 0n;
  for (let n = 1; n <= count; n++) {
    const last = n === count;
    const amountN = last ? total - each * BigInt(count - 1) : each;
    const interestN = last ? interest - paidInterest : interest / BigInt(count);
    const principalN = last ? principal - paidPrincipal : amountN - interestN;
    paidPrincipal += principalN;
    paidInterest += interestN;
    instalments.push({
      number: n,
      due_date: days ? addDays(QUOTE_DATE, term) : addMonths("2026-11-25", n - 1),
      principal: principalN.toString(),
      interest: interestN.toString(),
      amount: amountN.toString(),
    });
  }
  return {
    product_id: product.product_id,
    product_version: product.version,
    currency: "UGX",
    principal: principal.toString(),
    amount_received: (principal - feeTotal).toString(),
    fees,
    total_interest: interest.toString(),
    total_repayable: total.toString(),
    total_cost_of_credit: (interest + feeTotal).toString(),
    term,
    term_unit: product.term_unit,
    monthly_interest_rate: product.monthly_interest_rate,
    annual_interest_rate: product.annual_interest_rate,
    interest_basis: product.interest_basis,
    first_due_date: instalments[0].due_date,
    instalments,
    quoted_at: new Date().toISOString(),
  };
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}

const MAX_IMAGE = 5 * 1024 * 1024;

/** Minimal multipart reading: the `kind` field and the bytes of the `file` part. */
function readMultipart(buffer, contentType) {
  const boundary = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType ?? "");
  if (!boundary) return null;
  const marker = Buffer.from(`--${boundary[1] ?? boundary[2]}`);
  const parts = {};
  let start = buffer.indexOf(marker);
  while (start !== -1) {
    const next = buffer.indexOf(marker, start + marker.length);
    if (next === -1) break;
    const part = buffer.subarray(start + marker.length + 2, next - 2);
    const split = part.indexOf("\r\n\r\n");
    const head = part.subarray(0, split).toString("latin1");
    const name = /name="([^"]+)"/.exec(head)?.[1];
    if (name) parts[name] = part.subarray(split + 4);
    start = next;
  }
  return parts;
}

function isImage(bytes) {
  if (!bytes || bytes.length < 12) return false;
  const png = bytes[0] === 0x89 && bytes.subarray(1, 4).toString("latin1") === "PNG";
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const webp = bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP";
  return png || jpeg || webp;
}

const NIN = /^C[MF][A-Z0-9]{12}$/;

http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks);
    const isJson = (req.headers["content-type"] ?? "").includes("application/json");
    let body = {};
    if (isJson && raw.length > 0) {
      try {
        body = JSON.parse(raw.toString("utf8"));
      } catch {
        return send(res, 400, { error: "bad_request", detail: "invalid JSON" });
      }
    }
    const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
    const route = `${req.method} ${req.url}`;
    const signedIn = known.has(token);
    const unauthenticated = () => send(res, 401, { error: "authentication_required", detail: "Sign in." });

    if (route === "GET /v1/me") return signedIn ? send(res, 200, me(token)) : unauthenticated();
    if (route === "POST /v1/auth/signup") {
      if ("password" in body) return send(res, 422, { error: "validation_error", detail: "Extra field." });
      return send(res, 202, { status: "verification_sent" });
    }
    if (route === "POST /v1/auth/verify-email-code") {
      return body.code === "123456" ? send(res, 200, session(freshToken())) : send(res, 422, { error: "invalid_or_expired_code", detail: "That code is wrong or has expired." });
    }
    if (route === "POST /v1/auth/forgot-password") return send(res, 202, { status: "reset_code_sent" });
    if (route === "POST /v1/auth/verify-reset-code") {
      return body.code === "654321"
        ? send(res, 200, { reset_token: "reset-token-1", expires_at: new Date(Date.now() + 900_000).toISOString() })
        : send(res, 422, { error: "invalid_or_expired_code", detail: "That code is wrong or has expired." });
    }
    if (route === "POST /v1/auth/reset-password") {
      if (body.reset_token !== "reset-token-1") return send(res, 422, { error: "invalid_or_expired_token", detail: "Expired." });
      if (String(body.password ?? "").length < 10) return send(res, 422, { error: "validation_error", detail: "password must be 10 to 128 characters" });
      return send(res, 200, session(TOKENS.ready));
    }
    if (route === "POST /v1/me/password") {
      if (!signedIn) return unauthenticated();
      if (String(body.password ?? "").length < 10) return send(res, 422, { error: "validation_error", detail: "password must be 10 to 128 characters" });
      return send(res, 200, me(token));
    }
    if (route === "POST /v1/auth/resend-verification") return send(res, 202, {});
    if (route === "POST /v1/auth/login") {
      if (body.email === "unverified@example.com") return send(res, 403, { error: "email_not_verified", detail: "Confirm your email." });
      if (body.email === "jane@example.com" && body.password === "correct-horse-1") return send(res, 200, session(freshToken()));
      if (body.email === "sarah@example.com" && body.password === "correct-horse-1") return send(res, 200, session(TOKENS.ready));
      return send(res, 401, { error: "invalid_credentials", detail: "No match." });
    }
    if (route === "POST /v1/auth/verify-email") {
      return body.token === "valid-verify-token-123456" ? send(res, 200, session(freshToken())) : send(res, 422, { error: "invalid_or_expired_token", detail: "Expired." });
    }
    if (route === "POST /v1/auth/google") return send(res, 503, { error: "google_not_configured", detail: "Not set up." });
    if (route === "POST /v1/auth/logout") return send(res, 204);
    if (route === "POST /v1/me/onboarding") {
      if (!signedIn) return unauthenticated();
      const c = body.consents ?? {};
      const required = ["privacy_notice", "credit_reference_check", "accurate_information", "identity_verification"];
      if (!required.every((k) => c[k] === true)) return send(res, 422, { error: "validation_error", detail: "Consents are required." });
      const p = body.profile ?? {};
      if (!p.nationality || !p.district || !p.address || !p.employment_status || !p.occupation || !p.income_source || !/^\d+$/.test(p.monthly_income ?? "")) {
        return send(res, 422, { error: "validation_error", detail: "Check your profile." });
      }
      onboarded.add(token);
      return send(res, 200, me(token));
    }

    // --- Identity verification --------------------------------------------------------------
    if (req.url?.startsWith("/v1/me/identity") && !signedIn) return unauthenticated();
    if (route === "GET /v1/me/identity") return send(res, 200, identityView(token));
    if (route === "PUT /v1/me/identity" || route === "POST /v1/me/identity/documents") {
      const id = identityOf(token);
      if (id.status === "pending" || id.status === "verified") return send(res, 409, { error: "identity_locked", detail: "Locked." });
      if (req.method === "PUT") {
        const nin = String(body.nin ?? "").toUpperCase();
        if (!NIN.test(nin) || !/^[0-9]{9}$/.test(body.card_number ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(body.date_of_birth ?? "")) {
          return send(res, 422, { error: "validation_error", detail: "Check your ID details." });
        }
        id.details = { nin, card_number: body.card_number, date_of_birth: body.date_of_birth };
      } else {
        if (raw.length > MAX_IMAGE + 64 * 1024) return send(res, 413, { error: "file_too_large", detail: "Max 5 MB." });
        const parts = readMultipart(raw, req.headers["content-type"]);
        const kind = parts?.kind?.toString("utf8");
        if (!["id_front", "id_back", "selfie", "profile_photo", "income_proof"].includes(kind)) return send(res, 422, { error: "validation_error", detail: "kind" });
        const pdf = kind === "income_proof" && parts.file?.subarray(0, 5).toString("latin1") === "%PDF-";
        if (!pdf && !isImage(parts.file)) return send(res, 415, { error: "unsupported_image", detail: "Not an image." });
        if (parts.file.length > MAX_IMAGE) return send(res, 413, { error: "file_too_large", detail: "Max 5 MB." });
        id.documents = [...id.documents.filter((d) => d.kind !== kind), { kind, uploaded_at: new Date().toISOString() }];
        id.status = "in_progress";
        res.writeHead(201, { "Content-Type": "application/json" });
        return res.end(JSON.stringify(identityView(token)));
      }
      id.status = "in_progress";
      return send(res, 200, identityView(token));
    }
    if (route === "POST /v1/me/identity/submission") {
      const id = identityOf(token);
      const missing = [];
      if (!onboarded.has(token)) missing.push("onboarding");
      if (!id.details) missing.push("details");
      for (const kind of ["id_front", "id_back"]) if (!id.documents.some((d) => d.kind === kind)) missing.push(kind);
      if (missing.length) return send(res, 422, { error: "identity_incomplete", detail: "Incomplete.", missing });
      id.status = "pending";
      id.submitted_at = new Date().toISOString();
      return send(res, 200, identityView(token));
    }

    // --- Products, quotes, applications -------------------------------------------------------
    if (route === "GET /v1/loan-products/published") return send(res, 200, PRODUCTS);
    if (route === "GET /v1/me/borrowing-limit") return signedIn ? send(res, 200, borrowingLimit(token)) : unauthenticated();
    if (route === "POST /v1/loan-quotes") {
      const product = PRODUCTS.find((p) => p.product_id === body.product_id && p.version === body.product_version);
      if (!product) return send(res, 404, { error: "not_found", detail: "No such product version." });
      const amount = BigInt(/^\d{1,18}$/.test(body.amount ?? "") ? body.amount : "0");
      if (amount < BigInt(product.min_amount) || amount > BigInt(product.max_amount)) {
        return send(res, 422, { error: "domain_rule_violation", detail: "amount outside product limits" });
      }
      if (body.term_unit !== product.term_unit || !product.allowed_terms.includes(body.term)) {
        return send(res, 422, { error: "term_not_allowed", detail: "Term not allowed for this product." });
      }
      return send(res, 200, quoteFor(product, body.amount, body.term));
    }
    if (route === "POST /v1/loan-applications") {
      if (!signedIn) return unauthenticated();
      if (!["pending", "verified"].includes(identityOf(token).status)) {
        return send(res, 403, { error: "identity_not_submitted", detail: "Verify your identity first." });
      }
      const limit = borrowingLimit(token);
      if (limit.status === "frozen") return send(res, 403, { error: "borrowing_frozen", detail: "Borrowing is frozen." });
      if (BigInt(body.amount ?? "0") > BigInt(limit.limit)) {
        return send(res, 422, { error: "amount_above_limit", detail: "Amount above your limit.", limit: limit.limit });
      }
      const product = PRODUCTS.find((p) => p.product_id === body.product_id && p.version === body.product_version);
      if (product && (body.term_unit !== product.term_unit || !product.allowed_terms.includes(body.term))) {
        return send(res, 422, { error: "term_not_allowed", detail: "Term not allowed for this product." });
      }
      const id = `app-e2e-${String(applications.size + 1).padStart(4, "0")}`;
      const now = new Date();
      const view = {
        id,
        borrower_id: me(token).id,
        product_id: body.product_id,
        product_version: body.product_version,
        amount: body.amount,
        currency: "UGX",
        term: body.term,
        term_unit: body.term_unit,
        status: "submitted",
        submitted_at: now.toISOString(),
        sla_due_at: new Date(now.getTime() + 3 * 864e5).toISOString(),
        assignee_id: null,
        applicant: { nin: "CM9001234567AB", date_of_birth: "1994-03-12", mobile_money_number: "256772123456", ...body.applicant },
        decision: null,
        offer: null,
      };
      applications.set(id, { view, body });
      return send(res, 201, view);
    }
    if (req.method === "GET" && req.url?.startsWith("/v1/loan-applications/")) {
      const id = decodeURIComponent(req.url.slice("/v1/loan-applications/".length));
      const found = applications.get(id);
      return found ? send(res, 200, found.view) : send(res, 404, { error: "not_found", detail: "No such application." });
    }
    // Test hook: what the last application body looked like (never part of the real API).
    if (route === "GET /__e2e/applications") return send(res, 200, [...applications.values()].map((a) => a.body));
    if (req.method === "GET" && req.url?.startsWith("/v1/me/loan-applications")) return send(res, 200, { items: [], next_cursor: null });
    if (route === "GET /health") return send(res, 200, { status: "ok" });
    return send(res, 404, { error: "not_found", detail: route });
  })
  .listen(PORT, () => console.log(`mock backend on ${PORT}`));
