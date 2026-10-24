// Test-only stand-in for the FastAPI backend (docs/api/mvp-contract.md): accounts, identity
// verification, published products, quotes and applications. Server-rendered pages call /v1/me,
// so browser-side mocks are not enough. Numbers here are fixtures, not lending policy.
import http from "node:http";

const PORT = Number(process.env.MOCK_BACKEND_PORT ?? 8799);
export const TOKENS = {
  ready: "e2e-borrower-session-token",
  unverified: "e2e-unverified-session-token",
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
      status: token === TOKENS.ready ? "verified" : "not_started",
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

const PRODUCTS = [
  {
    product_id: "personal-loan",
    version: 3,
    currency: "UGX",
    min_amount: "100000",
    max_amount: "5000000",
    min_term_months: 1,
    max_term_months: 12,
    monthly_interest_rate: "2.5",
    annual_interest_rate: "30",
    interest_basis: "flat",
    fees: [{ name: "Arrangement fee", kind: "percentage", value: "1" }],
    published_at: "2026-10-01T06:00:00Z",
  },
  {
    product_id: "business-boost",
    version: 1,
    currency: "UGX",
    min_amount: "500000",
    max_amount: "10000000",
    min_term_months: 3,
    max_term_months: 24,
    monthly_interest_rate: "3",
    annual_interest_rate: "36",
    interest_basis: "flat",
    fees: [],
    published_at: "2026-10-01T06:00:00Z",
  },
];

function addMonths(iso, months) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 + months, d));
  return date.toISOString().slice(0, 10);
}

/** A deterministic flat-rate quote. The real backend prices from approved product versions. */
function quoteFor(product, amount, term) {
  const principal = BigInt(amount);
  const rateBp = BigInt(Math.round(Number(product.monthly_interest_rate) * 100));
  const interest = (principal * rateBp * BigInt(term)) / 10000n;
  const fees = product.fees.map((f) => ({ name: f.name, amount: ((principal * BigInt(Math.round(Number(f.value) * 100))) / 10000n).toString() }));
  const feeTotal = fees.reduce((sum, f) => sum + BigInt(f.amount), 0n);
  const total = principal + interest;
  const each = total / BigInt(term);
  const instalments = [];
  let paidPrincipal = 0n;
  let paidInterest = 0n;
  for (let n = 1; n <= term; n++) {
    const last = n === term;
    const amountN = last ? total - each * BigInt(term - 1) : each;
    const interestN = last ? interest - paidInterest : interest / BigInt(term);
    const principalN = last ? principal - paidPrincipal : amountN - interestN;
    paidPrincipal += principalN;
    paidInterest += interestN;
    instalments.push({
      number: n,
      due_date: addMonths("2026-11-25", n - 1),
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
    monthly_interest_rate: product.monthly_interest_rate,
    annual_interest_rate: product.annual_interest_rate,
    interest_basis: product.interest_basis,
    first_due_date: "2026-11-25",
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
    if (route === "POST /v1/auth/signup") return send(res, 202, { status: "verification_sent" });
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
        if (!["id_front", "id_back", "selfie"].includes(kind)) return send(res, 422, { error: "validation_error", detail: "kind" });
        if (!isImage(parts.file)) return send(res, 415, { error: "unsupported_image", detail: "Not an image." });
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
      if (!id.details) missing.push("details");
      for (const kind of ["id_front", "id_back"]) if (!id.documents.some((d) => d.kind === kind)) missing.push(kind);
      if (missing.length) return send(res, 422, { error: "identity_incomplete", detail: "Incomplete.", missing });
      id.status = "pending";
      id.submitted_at = new Date().toISOString();
      return send(res, 200, identityView(token));
    }

    // --- Products, quotes, applications -------------------------------------------------------
    if (route === "GET /v1/loan-products/published") return send(res, 200, PRODUCTS);
    if (route === "POST /v1/loan-quotes") {
      const product = PRODUCTS.find((p) => p.product_id === body.product_id && p.version === body.product_version);
      if (!product) return send(res, 404, { error: "not_found", detail: "No such product version." });
      const amount = BigInt(/^\d{1,18}$/.test(body.amount ?? "") ? body.amount : "0");
      if (amount < BigInt(product.min_amount) || amount > BigInt(product.max_amount)) {
        return send(res, 422, { error: "domain_rule_violation", detail: "amount outside product limits" });
      }
      if (body.term_months < product.min_term_months || body.term_months > product.max_term_months) {
        return send(res, 422, { error: "domain_rule_violation", detail: "term outside product limits" });
      }
      return send(res, 200, quoteFor(product, body.amount, body.term_months));
    }
    if (route === "POST /v1/loan-applications") {
      if (!signedIn) return unauthenticated();
      if (!["pending", "verified"].includes(identityOf(token).status)) {
        return send(res, 403, { error: "identity_not_submitted", detail: "Verify your identity first." });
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
        term_months: body.term_months,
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
