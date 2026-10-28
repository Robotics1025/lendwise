// Test-only stand-in for the FastAPI backend (docs/api/mvp-contract.md): staff sign-in and
// set-password, staff accounts, applications, identity reviews (with JPEG bytes), loan products
// and metrics. Server-rendered pages call /v1/me, so browser-side mocks are not enough.
// Every number and name here is a fixture, not lending policy and not a real person.
import { readFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.MOCK_BACKEND_PORT ?? 8796);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const JPEG = Object.fromEntries(["id_front", "id_back", "selfie"].map((k) => [k, readFileSync(path.join(HERE, "fixtures", `${k}.jpg`))]));

export const TOKENS = {
  admin: "e2e-admin-session-token",
  officer: "e2e-officer-session-token",
  auditor: "e2e-auditor-session-token",
  pm: "e2e-product-manager-token",
  borrower: "e2e-borrower-session-token",
};
const PEOPLE = {
  [TOKENS.admin]: { id: "staff-admin", email: "admin@lendwise.test", name: "Grace Akello", roles: ["admin", "credit_manager", "product_approver"] },
  [TOKENS.officer]: { id: "staff-officer", email: "officer@lendwise.test", name: "Ann Mukasa", roles: ["loan_officer"] },
  [TOKENS.auditor]: { id: "staff-auditor", email: "auditor@lendwise.test", name: "Peter Ouma", roles: ["auditor"] },
  [TOKENS.pm]: { id: "staff-pm", email: "pm@lendwise.test", name: "Rita Nalwoga", roles: ["product_manager"] },
  [TOKENS.borrower]: { id: "acc-borrower", email: "borrower@example.com", name: "Sarah Namutebi", roles: ["borrower"] },
};
const PASSWORD = "correct-horse-1";
const byEmail = Object.fromEntries(Object.entries(PEOPLE).map(([t, p]) => [p.email, t]));

const now = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const H = 3_600_000;

const me = (token) => {
  const p = PEOPLE[token];
  return { id: p.id, roles: p.roles, email: p.email, email_verified: true, display_name: p.name, mobile_money_number: null, onboarding_completed: true, identity_status: "not_started" };
};
const session = (token) => ({ token, expires_at: iso(now + 12 * H), me: me(token) });

const applicant = {
  nin: "CM9001234567AB",
  date_of_birth: "1994-03-12",
  mobile_money_number: "256772123456",
  income_source: "salaried",
  monthly_income: "1800000",
  existing_loans: "150000",
  purpose: "School fees for two children",
  weekly_affordable_repayment: "60000",
};
const app = (id, o = {}) => ({
  id,
  borrower_id: "acc-sarah",
  product_id: "salary-advance",
  product_version: 1,
  amount: "1000000",
  currency: "UGX",
  term_months: 6,
  status: "submitted",
  submitted_at: iso(now - 20 * H),
  sla_due_at: iso(now + 10 * H),
  assignee_id: null,
  applicant,
  decision: null,
  offer: null,
  ...o,
});
const APPS = [
  app("app-1001"),
  app("app-1002", { amount: "2500000", term_months: 12, status: "in_review", assignee_id: "staff-officer", sla_due_at: iso(now + 3 * H), borrower_id: "acc-john" }),
  app("app-1003", { amount: "450000", term_months: 3, sla_due_at: iso(now - 2 * H), borrower_id: "acc-john" }),
  app("app-unverified", { amount: "800000", borrower_id: "acc-pending", submitted_at: iso(now - 5 * H) }),
  app("app-0990", {
    status: "approved",
    amount: "1500000",
    submitted_at: iso(now - 72 * H),
    decision: { outcome: "approve", reason_codes: ["A01"], decided_at: iso(now - 60 * H), actor_id: "staff-officer", note: "Payslips match the declared income." },
    offer: { quote: { total_repayable: "1633950", amount_received: "1500000" }, issued_at: iso(now - 60 * H), expires_at: iso(now + 108 * H), accepted_at: null, confirmation_text_required: "I understand" },
  }),
];
const REASON_CODES = [
  { code: "R01", label: "affordability", borrower_text: "The requested repayments may be more than your income can support.", outcome: "reject" },
  { code: "R02", label: "incomplete_information", borrower_text: "Some information we need was missing from your application.", outcome: "reject" },
  { code: "R03", label: "identity_unverified", borrower_text: "We could not confirm your identity.", outcome: "reject" },
  { code: "A01", label: "meets_criteria", borrower_text: "Your application meets our criteria and your offer is ready.", outcome: "approve" },
];
const docs = [
  { kind: "id_front", uploaded_at: iso(now - 30 * H) },
  { kind: "id_back", uploaded_at: iso(now - 30 * H) },
  { kind: "selfie", uploaded_at: iso(now - 30 * H) },
];
const review = (o) => ({
  status: "pending",
  email: null,
  mobile_money_number: "256772123456",
  documents: docs,
  submitted_at: iso(now - 29 * H),
  decided_at: null,
  decided_by: null,
  reason_code: null,
  note: null,
  ...o,
});
const REVIEWS = [
  review({ account_id: "acc-sarah", full_name: "Sarah Namutebi", email: "sarah@example.com", nin: "CM9001234567AB", card_number: "012345678", date_of_birth: "1994-03-12" }),
  review({ account_id: "acc-pending", full_name: "Moses Waiswa", email: "moses@example.com", nin: "CM8807654321XY", card_number: "098765432", date_of_birth: "1988-07-01", submitted_at: iso(now - 6 * H) }),
  review({ account_id: "acc-john", status: "verified", full_name: "John Ssempa", email: "john@example.com", nin: "CM9102222333CD", card_number: "011122233", date_of_birth: "1991-01-20", decided_at: iso(now - 40 * H), decided_by: "staff-officer", reason_code: "ID_OK" }),
];
const terms = (o = {}) => ({
  currency: "UGX",
  min_amount: "100000",
  max_amount: "5000000",
  min_term_months: 1,
  max_term_months: 12,
  monthly_interest_rate: "2.5",
  annual_interest_rate: "30",
  interest_basis: "reducing",
  repayment_frequency: "monthly",
  fees: [],
  ...o,
});
const version = (o) => ({
  product_id: "salary-advance",
  status: "published",
  open_for_applications: true,
  terms: terms(),
  drafted_by: "staff-pm",
  drafted_at: iso(now - 400 * H),
  authors: ["staff-pm"],
  last_edited_at: iso(now - 400 * H),
  approval: { approver_id: "staff-checker", reference: "CRC-2026-14", approved_at: iso(now - 380 * H) },
  retirement: null,
  ...o,
});
const PRODUCTS = [
  {
    product_id: "salary-advance",
    versions: [
      version({ version: 1 }),
      version({ version: 2, status: "draft", open_for_applications: false, approval: null, terms: terms({ monthly_interest_rate: "2.4", fees: [{ name: "Processing", kind: "fixed", value: "10000" }] }) }),
    ],
  },
  { product_id: "boda-loan", versions: [version({ product_id: "boda-loan", version: 1, status: "draft", open_for_applications: false, approval: null, terms: terms({ min_amount: "300000", max_amount: "3000000", max_term_months: 9 }) })] },
];
const STAFF = [
  { id: "staff-admin", email: "admin@lendwise.test", full_name: "Grace Akello", roles: ["admin", "credit_manager", "product_approver"], active: true, invited_at: iso(now - 900 * H), activated_at: iso(now - 899 * H), last_sign_in_at: iso(now - 1 * H) },
  { id: "staff-officer", email: "officer@lendwise.test", full_name: "Ann Mukasa", roles: ["loan_officer"], active: true, invited_at: iso(now - 500 * H), activated_at: iso(now - 499 * H), last_sign_in_at: iso(now - 3 * H) },
  { id: "staff-auditor", email: "auditor@lendwise.test", full_name: "Peter Ouma", roles: ["auditor"], active: true, invited_at: iso(now - 200 * H), activated_at: null, last_sign_in_at: null },
  { id: "staff-old", email: "old@lendwise.test", full_name: "Brian Tumwine", roles: ["loan_officer"], active: false, invited_at: iso(now - 2000 * H), activated_at: iso(now - 1999 * H), last_sign_in_at: iso(now - 700 * H) },
];
const day = (offset) => new Date(now - offset * 24 * H).toISOString().slice(0, 10);
const METRICS = {
  open_applications: 4,
  sla_breaches: 1,
  approval_rate_30d: "66.7",
  median_hours_to_decision_30d: "4.0",
  p90_hours_to_decision_30d: "24.8",
  submitted_per_day: [3, 5, 4, 7, 9, 6, 2, 4, 8, 11, 7, 6, 9, 5].map((count, i) => ({ date: day(13 - i), count })),
};

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(body === undefined ? "" : JSON.stringify(body));
}
const err = (res, status, error, detail) => send(res, status, { error, detail });
const isStaff = (token) => PEOPLE[token] && !PEOPLE[token].roles.includes("borrower");

http
  .createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
    const url = new URL(req.url ?? "/", "http://mock");
    const p = url.pathname;
    const m = req.method;
    const q = url.searchParams;

    if (p === "/health") return send(res, 200, { status: "ok" });
    if (m === "POST" && p === "/v1/auth/login") {
      if (body.email === "disabled@lendwise.test") return err(res, 403, "account_disabled", "This account is deactivated.");
      const t = byEmail[body.email];
      return t && body.password === PASSWORD ? send(res, 200, session(t)) : err(res, 401, "invalid_credentials", "No match.");
    }
    if (m === "POST" && p === "/v1/auth/set-password") {
      return body.token === "valid-invite-token-1234567890" ? send(res, 200, session(TOKENS.officer)) : err(res, 422, "invalid_or_expired_token", "Expired.");
    }
    if (m === "POST" && p === "/v1/auth/logout") return send(res, 204);
    if (!PEOPLE[token]) return err(res, 401, "authentication_required", "Sign in.");
    if (m === "GET" && p === "/v1/me") return send(res, 200, me(token));
    if (!isStaff(token)) return err(res, 403, "forbidden", "Staff only.");
    const who = PEOPLE[token];

    // Applications
    if (m === "GET" && p === "/v1/loan-applications") {
      const statuses = q.get("status")?.split(",");
      let items = APPS.filter((a) => !statuses || statuses.includes(a.status));
      if (q.get("assignee") === "me") items = items.filter((a) => a.assignee_id === who.id);
      return send(res, 200, { items, next_cursor: null });
    }
    let match = p.match(/^\/v1\/loan-applications\/([^/]+)(\/[a-z]+)?$/);
    if (match) {
      const a = APPS.find((x) => x.id === match[1]);
      if (!a) return err(res, 404, "not_found", "No such application.");
      if (m === "GET" && !match[2]) return send(res, 200, a);
      if (m === "GET" && match[2] === "/activity") {
        return send(res, 200, [
          { event_type: "ApplicationSubmitted", occurred_at: a.submitted_at, actor_id: null, summary: "Submitted by the borrower" },
          ...(a.assignee_id ? [{ event_type: "ApplicationAssigned", occurred_at: iso(now - 18 * H), actor_id: a.assignee_id, summary: `Assigned to ${a.assignee_id}` }] : []),
          ...(a.decision ? [{ event_type: "LoanApproved", occurred_at: a.decision.decided_at, actor_id: a.decision.actor_id, summary: `Approved by ${a.decision.actor_id} (A01)` }] : []),
        ]);
      }
      if (m === "POST" && match[2] === "/assignment") return send(res, 200, { ...a, status: "in_review", assignee_id: body.assignee_id });
      if (m === "POST" && match[2] === "/decision") {
        if (!req.headers["idempotency-key"]) return err(res, 422, "validation_error", "Idempotency-Key required.");
        if (body.outcome === "approve" && a.borrower_id === "acc-pending") return err(res, 409, "identity_not_verified", "The borrower's identity is not verified yet.");
        return send(res, 200, {
          ...a,
          status: body.outcome === "approve" ? "approved" : "rejected",
          decision: { outcome: body.outcome, reason_codes: body.reason_codes, note: body.note, decided_at: iso(Date.now()), actor_id: who.id },
          offer: body.outcome === "approve" ? { quote: { total_repayable: "1089300", amount_received: a.amount }, issued_at: iso(Date.now()), expires_at: iso(Date.now() + 168 * H), accepted_at: null, confirmation_text_required: "I understand" } : null,
        });
      }
    }
    if (m === "GET" && p === "/v1/reason-codes") return send(res, 200, REASON_CODES);
    if (m === "GET" && p === "/v1/origination/metrics") return send(res, 200, METRICS);

    // Identity reviews
    if (m === "GET" && p === "/v1/identity-reviews") return send(res, 200, { items: REVIEWS.filter((r) => r.status === (q.get("status") ?? "pending")), next_cursor: null });
    match = p.match(/^\/v1\/identity-reviews\/([^/]+)(?:\/documents\/([a-z_]+)|\/(decision))?$/);
    if (match) {
      const r = REVIEWS.find((x) => x.account_id === match[1]);
      if (!r) return err(res, 404, "not_found", "No identity for this account.");
      if (m === "GET" && match[2]) {
        if (!who.roles.some((x) => x === "loan_officer" || x === "credit_manager")) return err(res, 403, "forbidden", "Not allowed to view ID images.");
        const bytes = JPEG[match[2]];
        if (!bytes) return err(res, 404, "not_found", "No such document.");
        res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store", "Content-Length": bytes.length });
        return res.end(bytes);
      }
      if (m === "GET") return send(res, 200, r);
      if (m === "POST" && match[3]) {
        if (r.status !== "pending") return err(res, 409, "state_conflict", "Not pending.");
        return send(res, 200, { ...r, status: body.outcome === "verify" ? "verified" : "rejected", decided_at: iso(Date.now()), decided_by: who.id, reason_code: body.reason_code, note: body.note });
      }
    }

    // Products
    if (m === "GET" && p === "/v1/loan-products") return send(res, 200, PRODUCTS);
    match = p.match(/^\/v1\/loan-products\/([^/]+)(?:\/drafts(?:\/(\d+))?|\/versions\/(\d+)\/(publication|retirement))?$/);
    if (match) {
      const prod = PRODUCTS.find((x) => x.product_id === match[1]);
      if (m === "GET") return prod ? send(res, 200, prod) : err(res, 404, "not_found", "No such product.");
      const v = (n) => prod?.versions.find((x) => x.version === Number(n));
      if (m === "POST" && p.endsWith("/drafts")) return send(res, 201, version({ product_id: match[1], version: (prod?.versions.length ?? 0) + 1, status: "draft", open_for_applications: false, approval: null, terms: { ...terms(), ...body }, authors: [who.id], drafted_by: who.id }));
      if (m === "PATCH" && match[2]) return send(res, 200, { ...v(match[2]), terms: { ...terms(), ...body }, authors: [...new Set([...v(match[2]).authors, who.id])] });
      if (m === "POST" && match[4] === "publication") {
        if (v(match[3]).authors.includes(who.id)) return err(res, 422, "domain_rule_violation", "An author cannot publish their own draft.");
        return send(res, 200, { ...v(match[3]), status: "published", open_for_applications: true, approval: { approver_id: who.id, reference: body.approval_reference, approved_at: iso(Date.now()) } });
      }
      if (m === "POST" && match[4] === "retirement") return send(res, 200, { ...v(match[3]), status: "retired", open_for_applications: false, retirement: { actor_id: who.id, reason: body.reason, retired_at: iso(Date.now()) } });
    }

    // Staff
    if (p === "/v1/staff" && m === "GET") return send(res, 200, { items: STAFF, next_cursor: null });
    if (p === "/v1/staff" && m === "POST") {
      if (STAFF.some((s) => s.email === body.email)) return err(res, 409, "email_in_use", "Email in use.");
      return send(res, 201, { id: `staff-${Date.now()}`, email: body.email, full_name: body.full_name, roles: body.roles, active: true, invited_at: iso(Date.now()), activated_at: null, last_sign_in_at: null });
    }
    match = p.match(/^\/v1\/staff\/([^/]+)$/);
    if (match && m === "PATCH") {
      const s = STAFF.find((x) => x.id === match[1]);
      if (!s) return err(res, 404, "not_found", "No such staff member.");
      if (s.id === who.id && (body.active === false || (body.roles && !body.roles.includes("admin")))) return err(res, 409, "cannot_modify_self", "Admins cannot remove their own admin role or deactivate themselves.");
      return send(res, 200, { ...s, ...body });
    }
    return err(res, 404, "not_found", `${m} ${p}`);
  })
  .listen(PORT, () => console.log(`admin mock backend on ${PORT}`));
