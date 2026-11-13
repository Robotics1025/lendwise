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
  /** Product manager AND approver: the maker of draft limit policy v2, so publish is blocked for them. */
  maker: "e2e-maker-checker-token",
  borrower: "e2e-borrower-session-token",
  /** Operations: sends held or failed money and checks open payments with the provider. */
  ops: "e2e-operations-session-token",
};
const PEOPLE = {
  [TOKENS.admin]: { id: "staff-admin", email: "admin@lendwise.test", name: "Grace Akello", roles: ["admin", "credit_manager", "product_approver"] },
  [TOKENS.officer]: { id: "staff-officer", email: "officer@lendwise.test", name: "Ann Mukasa", roles: ["loan_officer"] },
  [TOKENS.auditor]: { id: "staff-auditor", email: "auditor@lendwise.test", name: "Peter Ouma", roles: ["auditor"] },
  [TOKENS.pm]: { id: "staff-pm", email: "pm@lendwise.test", name: "Rita Nalwoga", roles: ["product_manager"] },
  [TOKENS.maker]: { id: "staff-pm", email: "pm2@lendwise.test", name: "Rita Nalwoga", roles: ["product_manager", "product_approver"] },
  [TOKENS.borrower]: { id: "acc-borrower", email: "borrower@example.com", name: "Sarah Namutebi", roles: ["borrower"] },
  [TOKENS.ops]: { id: "staff-ops", email: "ops@lendwise.test", name: "Moses Kiggundu", roles: ["operations"] },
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
  term: 6,
  term_unit: "month",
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
  app("app-1002", { amount: "2500000", term: 12, status: "in_review", assignee_id: "staff-officer", sla_due_at: iso(now + 3 * H), borrower_id: "acc-john" }),
  app("app-1003", { amount: "450000", product_id: "quick-loan", term: 14, term_unit: "day", sla_due_at: iso(now - 2 * H), borrower_id: "acc-john" }),
  // Used only by the adjust-limit e2e (it changes this borrower's limit in the mock).
  app("app-1004", { amount: "300000", product_id: "quick-loan", term: 7, term_unit: "day", borrower_id: "acc-grace", submitted_at: iso(now - 2 * H) }),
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
  term_unit: "month",
  allowed_terms: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  repayment_style: "monthly_instalments",
  monthly_interest_rate: "2.5",
  annual_interest_rate: "30",
  interest_basis: "reducing",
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
  { product_id: "boda-loan", versions: [version({ product_id: "boda-loan", version: 1, status: "draft", open_for_applications: false, approval: null, terms: terms({ min_amount: "300000", max_amount: "3000000", allowed_terms: [3, 6, 9] }) })] },
  {
    product_id: "quick-loan",
    versions: [
      version({ product_id: "quick-loan", version: 1, terms: terms({ min_amount: "50000", max_amount: "2000000", term_unit: "day", allowed_terms: [7, 14, 30], repayment_style: "single", interest_basis: "flat" }) }),
      // A draft above the 2.8% cap: publication is refused with 422 rate_above_cap.
      version({ product_id: "quick-loan", version: 2, status: "draft", open_for_applications: false, approval: null, terms: terms({ min_amount: "50000", max_amount: "2000000", term_unit: "day", allowed_terms: [7, 14, 30], repayment_style: "single", interest_basis: "flat", monthly_interest_rate: "3.1", annual_interest_rate: "37.2" }) }),
    ],
  },
];

// --- Borrowing limits (ADR 0007). Placeholder seed values, not approved policy. -------------------------
const LEVELS = ["100000", "200000", "400000", "700000", "1000000", "2000000"].map((limit, i) => ({ level: i + 1, limit }));
const POLICIES = [
  { version: 1, status: "published", levels: LEVELS, start_level: 1, default_after_days: 30, author_id: "system-seed", approver_id: "system-seed-approver", created_at: iso(now - 300 * H), published_at: iso(now - 300 * H) },
  {
    version: 2,
    status: "draft",
    levels: ["150000", "300000", "500000", "800000", "1200000", "2000000"].map((limit, i) => ({ level: i + 1, limit })),
    start_level: 1,
    default_after_days: 45,
    author_id: "staff-pm",
    approver_id: null,
    created_at: iso(now - 20 * H),
    published_at: null,
  },
];
const LIMITS = {
  "acc-grace": {
    limit: "200000",
    level: 2,
    status: "active",
    source: "policy",
    history: [{ at: iso(now - 90 * H), from_limit: "0", to_limit: "200000", cause: "policy_start", actor_id: null, reason: null }],
  },
  "acc-sarah": {
    limit: "400000",
    level: 3,
    status: "active",
    source: "policy",
    history: [
      { at: iso(now - 100 * H), from_limit: "200000", to_limit: "400000", cause: "promotion", actor_id: null, reason: null },
      { at: iso(now - 200 * H), from_limit: "100000", to_limit: "200000", cause: "promotion", actor_id: null, reason: null },
      { at: iso(now - 300 * H), from_limit: "0", to_limit: "100000", cause: "policy_start", actor_id: null, reason: null },
    ],
  },
  "acc-john": {
    limit: "100000",
    level: 1,
    status: "frozen",
    source: "policy",
    history: [
      { at: iso(now - 50 * H), from_limit: "700000", to_limit: "100000", cause: "demotion", actor_id: null, reason: null },
      { at: iso(now - 400 * H), from_limit: "0", to_limit: "100000", cause: "policy_start", actor_id: null, reason: null },
    ],
  },
};
function limitView(id) {
  const l = LIMITS[id];
  const next = l.level !== null && l.status === "active" ? LEVELS[l.level] ?? null : null;
  return {
    borrower_id: id,
    currency: "UGX",
    limit: l.limit,
    level: l.level,
    status: l.status,
    source: l.source,
    levels: LEVELS,
    next_limit: next ? next.limit : null,
    how_to_increase:
      l.status === "frozen"
        ? "Repay your overdue loan in full to borrow again."
        : next && l.source === "policy"
          ? `Repay on time to unlock UGX ${Number(next.limit).toLocaleString("en-US")}`
          : null,
    updated_at: l.history[0]?.at ?? iso(now),
  };
}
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

// Support tickets and the portfolio (test data only, not real lending figures).
const TICKETS = [
  { id: "t-1", reference: "LW-7K2Q9P", category: "repayment", subject: "Paid but the app still shows overdue", status: "open", created_at: iso(now - 26 * H), updated_at: iso(now - 0.2 * H), unread_count: 0, borrower_id: "acc-sarah", staff_unread_count: 2,
    messages: [
      { id: "m1", author: "borrower", author_name: null, body: "I paid 50,000 by MTN yesterday but the app says I am overdue.", created_at: iso(now - 26 * H) },
      { id: "m2", author: "system", author_name: null, body: "Thanks, we have your request. Our team usually replies within a few hours.", created_at: iso(now - 26 * H + 1000) },
      { id: "m3", author: "staff", author_name: "Ann Mukasa", body: "Thanks Sarah. I am checking with the provider now.", created_at: iso(now - 3 * H) },
      { id: "m4", author: "borrower", author_name: null, body: "Okay, here is the transaction ID: MP2611.", created_at: iso(now - 0.3 * H) },
      { id: "m5", author: "borrower", author_name: null, body: "Any news?", created_at: iso(now - 0.2 * H) },
    ] },
  { id: "t-2", reference: "LW-AB12CD", category: "account", subject: "Change my mobile money number", status: "answered", created_at: iso(now - 50 * H), updated_at: iso(now - 20 * H), unread_count: 1, borrower_id: "acc-john", staff_unread_count: 0,
    messages: [
      { id: "n1", author: "borrower", author_name: null, body: "I have a new Airtel line.", created_at: iso(now - 50 * H) },
      { id: "n2", author: "staff", author_name: "Grace Akello", body: "Update it under Profile, then verify the code we send.", created_at: iso(now - 20 * H) },
    ] },
  { id: "t-3", reference: "LW-Q9W8E7", category: "payout", subject: "When will my money arrive?", status: "open", created_at: iso(now - 5 * H), updated_at: iso(now - 4 * H), unread_count: 0, borrower_id: "acc-pending", staff_unread_count: 0,
    messages: [{ id: "p1", author: "borrower", author_name: null, body: "My loan was approved this morning.", created_at: iso(now - 5 * H) }] },
  { id: "t-4", reference: "LW-ES44RT", category: "repayment", subject: "Can I pay a little late this month?", status: "open", created_at: iso(now - 1.5 * H), updated_at: iso(now - 0.6 * H), unread_count: 0, borrower_id: "acc-esther", staff_unread_count: 1,
    messages: [
      { id: "e1", author: "borrower", author_name: null, body: "My salary is delayed this month. Can I pay on the 5th instead?", created_at: iso(now - 0.6 * H) },
    ] },
  { id: "t-5", reference: "LW-DS90PL", category: "payout", subject: "Money not received", status: "open", created_at: iso(now - 20 * H), updated_at: iso(now - 1.1 * H), unread_count: 0, borrower_id: "acc-david", staff_unread_count: 3,
    messages: [
      { id: "d1", author: "borrower", author_name: null, body: "The app says approved but nothing came to my MTN number.", created_at: iso(now - 20 * H) },
      { id: "d2", author: "system", author_name: null, body: "Thanks, we have your request. Our team usually replies within a few hours.", created_at: iso(now - 20 * H + 1000) },
      { id: "d3", author: "borrower", author_name: null, body: "Hello?", created_at: iso(now - 3 * H) },
      { id: "d4", author: "borrower", author_name: null, body: "Please check, I need it for school fees.", created_at: iso(now - 1.1 * H) },
    ] },
  { id: "t-6", reference: "LW-RA12KM", category: "loan", subject: "Clearance letter", status: "answered", created_at: iso(now - 30 * H), updated_at: iso(now - 6 * H), unread_count: 0, borrower_id: "acc-ruth", staff_unread_count: 0,
    messages: [
      { id: "r1", author: "borrower", author_name: null, body: "I finished paying. Can I get a clearance letter?", created_at: iso(now - 30 * H) },
      { id: "r2", author: "staff", author_name: "Ann Mukasa", body: "Congratulations Ruth! The letter is in the app under Loans, Paid off.", created_at: iso(now - 6 * H) },
    ] },
  { id: "t-7", reference: "LW-GA77QZ", category: "account", subject: "How do I raise my limit?", status: "closed", created_at: iso(now - 80 * H), updated_at: iso(now - 70 * H), unread_count: 0, borrower_id: "acc-grace", staff_unread_count: 0,
    messages: [
      { id: "g1", author: "borrower", author_name: null, body: "How can I borrow more next time?", created_at: iso(now - 80 * H) },
      { id: "g2", author: "staff", author_name: "Grace Akello", body: "Pay on time and your limit grows with each loan.", created_at: iso(now - 72 * H) },
      { id: "g3", author: "borrower", author_name: null, body: "Thank you!", created_at: iso(now - 70 * H) },
    ] },
];
const lastOf = (t) => {
  const m = t.messages[t.messages.length - 1];
  return m ? { author: m.author, body: m.body.slice(0, 120), created_at: m.created_at } : null;
};
const ticketView = ({ messages, ...t }) => ({ ...t, last_message: lastOf({ messages }) });
const PORTFOLIO = {
  as_of: iso(now),
  loan_count: 48,
  loans_by_status: { awaiting_payout: 3, payout_failed: 1, active: 31, repaid: 13 },
  currencies: [
    { currency: "UGX", disbursed_total: "184500000", outstanding_balance: "92750000", repaid_total: "101300000", overdue_amount: "6400000", overdue_count: 6,
      buckets: [{ bucket: "1-7", count: 3, amount: "2100000" }, { bucket: "8-30", count: 2, amount: "2800000" }, { bucket: "31+", count: 1, amount: "1500000" }] },
  ],
};
// Loans, payments, late payers and the audit log (test data only, not real lending figures).
const LOAN_READERS = ["loan_officer", "credit_manager", "operations", "auditor"];
const D = 24 * H;
const dayOnly = (ms) => iso(ms).slice(0, 10);
const NAMES = { "acc-sarah": "Sarah Namutebi", "acc-john": "John Okello", "acc-pending": "Joan Nakato", "acc-esther": "Esther Auma", "acc-david": "David Ssali", "acc-ruth": "Ruth Akello" };
const PHONES = { "acc-sarah": "**********456", "acc-john": "**********112", "acc-pending": "**********908", "acc-esther": "**********774", "acc-david": "**********330", "acc-ruth": "**********561" };
const schedule = (start, n, amount, paid) =>
  Array.from({ length: n }, (_, i) => ({ number: i + 1, due_date: dayOnly(start + (i + 1) * 30 * D), amount, status: i < paid ? "paid" : start + (i + 1) * 30 * D < now ? "overdue" : "due" }));
const loanOf = (id, borrower, o = {}) => {
  const accepted = o.accepted ?? now - 40 * D;
  return {
    id,
    borrower_id: borrower,
    product_id: o.product_id ?? "salary-advance",
    status: o.status ?? "active",
    currency: "UGX",
    principal: o.principal ?? "1000000",
    amount_received: o.amount_received ?? "980000",
    fees: "20000",
    total_interest: o.total_interest ?? "120000",
    total_repayable: o.total_repayable ?? "1140000",
    paid: o.paid ?? "380000",
    balance: o.balance ?? "760000",
    payout_status: o.payout_status ?? "succeeded",
    pay_to: PHONES[borrower],
    next_due_date: o.next_due_date === undefined ? dayOnly(now + 9 * D) : o.next_due_date,
    next_due_amount: o.next_due_amount === undefined ? "380000" : o.next_due_amount,
    amount_overdue: o.amount_overdue ?? "0",
    days_overdue: o.days_overdue ?? 0,
    accepted_at: iso(accepted),
    activated_at: o.status === "awaiting_payout" || o.status === "payout_failed" ? null : iso(accepted + 0.1 * H),
    closed_at: o.status === "repaid" ? iso(now - 2 * D) : null,
    instalments: o.instalments ?? schedule(accepted, 3, "380000", 1),
    payments: o.payments ?? [
      { id: `${id}-out`, kind: "payout", amount: o.amount_received ?? "980000", status: "succeeded", created_at: iso(accepted + 0.05 * H), updated_at: iso(accepted + 0.1 * H), method: "mobile_money", pay_from: null, checkout_url: null },
      { id: `${id}-r1`, kind: "repayment", amount: "380000", status: "succeeded", created_at: iso(accepted + 29 * D), updated_at: iso(accepted + 29 * D + 60_000), method: "mobile_money", pay_from: PHONES[borrower], checkout_url: null },
    ],
  };
};
const LOANS = [
  loanOf("loan-2041", "acc-pending", { status: "awaiting_payout", payout_status: "held", accepted: now - 3 * H, paid: "0", balance: "1140000", payments: [{ id: "loan-2041-out", kind: "payout", amount: "980000", status: "held", created_at: iso(now - 3 * H), updated_at: iso(now - 3 * H), method: "mobile_money", pay_from: null, checkout_url: null }], instalments: schedule(now - 3 * H, 3, "380000", 0) }),
  loanOf("loan-2039", "acc-david", { status: "payout_failed", payout_status: "failed", accepted: now - 20 * H, principal: "500000", amount_received: "490000", paid: "0", balance: "560000", total_repayable: "560000", payments: [{ id: "loan-2039-out", kind: "payout", amount: "490000", status: "failed", created_at: iso(now - 20 * H), updated_at: iso(now - 19 * H), method: "mobile_money", pay_from: null, checkout_url: null }], instalments: schedule(now - 20 * H, 2, "280000", 0) }),
  loanOf("loan-2033", "acc-sarah", {
    accepted: now - 70 * D,
    days_overdue: 9,
    amount_overdue: "380000",
    next_due_date: dayOnly(now - 9 * D),
    instalments: schedule(now - 70 * D, 3, "380000", 1),
    payments: [
      { id: "loan-2033-out", kind: "payout", amount: "980000", status: "succeeded", created_at: iso(now - 70 * D), updated_at: iso(now - 70 * D + 60_000), method: "mobile_money", pay_from: null, checkout_url: null },
      { id: "loan-2033-r1", kind: "repayment", amount: "380000", status: "succeeded", created_at: iso(now - 41 * D), updated_at: iso(now - 41 * D + 60_000), method: "mobile_money", pay_from: "**********456", checkout_url: null },
      { id: "loan-2033-r2", kind: "repayment", amount: "380000", status: "failed", created_at: iso(now - 8 * D), updated_at: iso(now - 8 * D + 1_800_000), method: "card", pay_from: null, checkout_url: null },
      { id: "loan-2033-r3", kind: "repayment", amount: "380000", status: "unknown", created_at: iso(now - 2 * H), updated_at: iso(now - 2 * H), method: "mobile_money", pay_from: "**********456", checkout_url: null },
    ],
  }),
  loanOf("loan-2030", "acc-john", { accepted: now - 45 * D, days_overdue: 0 }),
  loanOf("loan-2024", "acc-esther", { accepted: now - 95 * D, days_overdue: 34, amount_overdue: "760000", next_due_date: dayOnly(now - 34 * D), instalments: schedule(now - 95 * D, 3, "380000", 1) }),
  loanOf("loan-2019", "acc-ruth", { status: "repaid", accepted: now - 120 * D, paid: "1140000", balance: "0", next_due_date: null, next_due_amount: null, instalments: schedule(now - 120 * D, 3, "380000", 3) }),
];
const REASONS = { "loan-2033-r2": "checkout expired" };
const staffPayment = (l, pay) => ({ id: pay.id, loan_id: l.id, borrower_id: l.borrower_id, kind: pay.kind, amount: pay.amount, currency: "UGX", status: pay.status, msisdn: pay.kind === "payout" ? l.pay_to : pay.method === "card" ? "" : pay.pay_from ?? "", created_at: pay.created_at, updated_at: pay.updated_at, method: pay.method, reason: REASONS[pay.id] ?? null });
const allPayments = () => LOANS.flatMap((l) => l.payments.map((pay) => staffPayment(l, pay))).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
const bucketOf = (d) => (d >= 31 ? "31+" : d >= 8 ? "8-30" : "1-7");
const loanDetail = (l) => ({
  loan: l,
  payments: l.payments.map((pay) => staffPayment(l, pay)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)),
  journal: l.activated_at
    ? [{ id: `${l.id}-j1`, posted_at: l.activated_at, memo: "Loan paid out", currency: "UGX", lines: [{ account: "loans_receivable", debit: l.principal, credit: "0" }, { account: "cash_mobile_money", debit: "0", credit: l.amount_received }, { account: "fee_income", debit: "0", credit: l.fees }] }]
    : [],
});
const AUDIT = [
  { id: "aud-5", occurred_at: iso(now - 1 * H), actor_id: "staff-admin", action: "staff.roles_changed", account_id: "staff-officer", detail: { roles: "loan_officer" } },
  { id: "aud-4", occurred_at: iso(now - 5 * H), actor_id: "staff-officer", action: "identity.verified", account_id: "3f2a1c4e-0000-4000-8000-000000000001", detail: { reason_code: "ID_OK" } },
  { id: "aud-3", occurred_at: iso(now - 30 * H), actor_id: "staff-officer", action: "identity.rejected", account_id: "3f2a1c4e-0000-4000-8000-000000000002", detail: { reason_code: "NAME_MISMATCH" } },
  { id: "aud-2", occurred_at: iso(now - 50 * H), actor_id: "staff-admin", action: "staff.invited", account_id: "staff-auditor", detail: {} },
  { id: "aud-1", occurred_at: iso(now - 80 * H), actor_id: "acc-sarah", action: "identity.submitted", account_id: "3f2a1c4e-0000-4000-8000-000000000001", detail: {} },
];
const SUPPORT_READERS = ["operations", "loan_officer", "credit_manager", "admin", "auditor"];

const customer = (id, name, o = {}) => ({
  id,
  full_name: name,
  email: `${id.replace("acc-", "")}@example.com`,
  sign_in_phone: "**********456",
  mobile_money_number: "**********456",
  active: true,
  created_at: iso(now - 1200 * H),
  last_sign_in_at: iso(now - 6 * H),
  onboarding_completed_at: iso(now - 1199 * H),
  profile: { nationality: "Ugandan", district: "Kampala", address: "Plot 4, Ntinda", gender: null, employment_status: "employed", occupation: "Teacher", employer: "Ntinda Primary", income_source: "salary", monthly_income: "1800000" },
  identity: { status: "verified", nin_masked: "**********67AB", card_number_masked: "*****5678", submitted_at: iso(now - 1190 * H), decided_at: iso(now - 1180 * H), decided_by: "staff-officer", reason_code: "ID_OK" },
  identity_history: [
    { id: `${id}-a2`, occurred_at: iso(now - 1180 * H), actor_id: "staff-officer", action: "identity.verified", account_id: id, detail: { reason_code: "ID_OK" } },
    { id: `${id}-a1`, occurred_at: iso(now - 1190 * H), actor_id: id, action: "identity.submitted", account_id: id, detail: {} },
  ],
  consents: [{ kind: "privacy_notice", granted: true, recorded_at: iso(now - 1199 * H), notice_version: "2026-09" }],
  marketing_opt_in: false,
  referral_code_used: null,
  referred: [],
  ...o,
});
const CUSTOMERS = [
  customer("acc-sarah", "Sarah Namutebi"),
  customer("acc-john", "John Ssempa", { sign_in_phone: "**********321", mobile_money_number: "**********321" }),
  customer("acc-grace", "Grace Atim", { sign_in_phone: "**********654", mobile_money_number: "**********654" }),
  customer("acc-pending", "Moses Waiswa", {
    sign_in_phone: "**********987",
    mobile_money_number: "**********987",
    identity: { status: "pending", nin_masked: "**********12CD", card_number_masked: "*****1234", submitted_at: iso(now - 3 * H), decided_at: null, decided_by: null, reason_code: null },
    identity_history: [],
  }),
  customer("acc-esther", "Esther Auma", { sign_in_phone: "**********774", mobile_money_number: "**********774", profile: { nationality: "Ugandan", district: "Gulu", address: "Pece, Gulu City", gender: null, employment_status: "employed", occupation: "Nurse", employer: "Gulu Regional Hospital", income_source: "salary", monthly_income: "1500000" } }),
  customer("acc-david", "David Ssali", { sign_in_phone: "**********330", mobile_money_number: "**********330", profile: { nationality: "Ugandan", district: "Wakiso", address: "Kira", gender: null, employment_status: "self_employed", occupation: "Boda boda rider", employer: null, income_source: "business", monthly_income: "900000" } }),
  customer("acc-ruth", "Ruth Akello", { sign_in_phone: "**********561", mobile_money_number: "**********561" }),
];
/** Test numbers only: operations see the full number (the contract masks it for everyone else). */
const FULL_PHONES = { "acc-sarah": "+256772000456", "acc-john": "+256701000321", "acc-grace": "+256752000654", "acc-pending": "+256782000987", "acc-esther": "+256772000774", "acc-david": "+256703000330", "acc-ruth": "+256774000561" };
// More borrowers so the lists page (test fixtures: made-up names, not real people).
const FIRST = ["Agnes", "Brian", "Christine", "Daniel", "Eva", "Francis", "Gloria", "Henry", "Irene", "Isaac", "Juliet", "Kenneth", "Lydia", "Martin", "Norah", "Oscar", "Patience", "Robert", "Stella", "Timothy", "Winnie", "Yusuf", "Zainab", "Allan", "Betty", "Charles", "Dorothy", "Edward", "Faith", "Geoffrey"];
const LAST = ["Nansubuga", "Mugisha", "Achieng", "Kato", "Nalubega", "Opio", "Namirembe", "Tumusiime", "Adong", "Kizza", "Nakimuli", "Byaruhanga", "Apio", "Ssekandi", "Akello", "Musoke", "Nabirye", "Okot", "Nakato", "Wasswa", "Aber", "Lubega", "Namata", "Ochieng", "Kyomuhendo", "Mukasa", "Atuhaire", "Ouma", "Nantongo", "Kaggwa"];
const ID_CYCLE = ["verified", "verified", "pending", "verified", "not_started", "verified", "in_progress", "verified", "rejected", "verified"];
const EXTRA = FIRST.map((first, i) => {
  const id = `acc-x${String(i + 1).padStart(2, "0")}`;
  const status = ID_CYCLE[i % ID_CYCLE.length];
  const phone = `**********${String(100 + i * 7).slice(-3)}`;
  NAMES[id] = `${first} ${LAST[i]}`;
  PHONES[id] = phone;
  return customer(id, `${first} ${LAST[i]}`, {
    sign_in_phone: phone,
    mobile_money_number: phone,
    created_at: iso(now - (30 + i * 9) * H),
    identity: { status, nin_masked: status === "not_started" ? null : "**********34EF", card_number_masked: null, submitted_at: status === "not_started" || status === "in_progress" ? null : iso(now - (20 + i * 9) * H), decided_at: null, decided_by: null, reason_code: null },
    identity_history: [],
  });
});
CUSTOMERS.push(...EXTRA);
CUSTOMERS.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
EXTRA.slice(0, 14).forEach((c, i) => {
  const principal = String(300000 + ((i * 175000) % 2200000));
  LOANS.push(loanOf(`loan-${1990 - i}`, c.id, { accepted: now - (12 + i * 4) * D, principal, amount_received: principal, balance: String(Math.round(Number(principal) * 0.7)), total_repayable: String(Math.round(Number(principal) * 1.12)), next_due_amount: String(Math.round(Number(principal) * 0.37)), instalments: schedule(now - (12 + i * 4) * D, 3, String(Math.round(Number(principal) * 0.37)), 0) }));
});
EXTRA.slice(0, 9).forEach((c, i) =>
  AUDIT.push({ id: `aud-x${i}`, occurred_at: iso(now - (90 + i * 11) * H), actor_id: i % 2 ? "staff-officer" : "staff-admin", action: i % 3 === 0 ? "identity.verified" : i % 3 === 1 ? "identity.submitted" : "staff.roles_changed", account_id: `3f2a1c4e-0000-4000-8000-0000000001${String(i).padStart(2, "0")}`, detail: i % 3 === 0 ? { reason_code: "ID_OK" } : {} }),
);
EXTRA.slice(14, 22).forEach((c, i) =>
  APPS.push(app(`app-1${String(10 + i)}`, { borrower_id: c.id, amount: String(200000 + i * 150000), product_id: i % 2 ? "quick-loan" : "salary-advance", term: i % 2 ? 14 : 3, term_unit: i % 2 ? "day" : "month", submitted_at: iso(now - (3 + i) * H), sla_due_at: iso(now + (30 + i) * H) })),
);
const DATA_REQUESTS = [
  { id: "dr-1", kind: "access", status: "received", details: "Please send me a copy of everything you hold about me.", created_at: iso(now - 48 * H), due_at: iso(now + 672 * H), decided_at: null, note: null, borrower_id: "acc-sarah", decided_by: null, overdue: false },
];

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
        if (Number(v(match[3]).terms.monthly_interest_rate) > 2.8) return send(res, 422, { error: "rate_above_cap", cap: "2.8" });
        return send(res, 200, { ...v(match[3]), status: "published", open_for_applications: true, approval: { approver_id: who.id, reference: body.approval_reference, approved_at: iso(Date.now()) } });
      }
      if (m === "POST" && match[4] === "retirement") return send(res, 200, { ...v(match[3]), status: "retired", open_for_applications: false, retirement: { actor_id: who.id, reason: body.reason, retired_at: iso(Date.now()) } });
    }

    // Borrowing limits
    match = p.match(/^\/v1\/borrowers\/([^/]+)\/borrowing-limit(\/adjustments)?$/);
    if (match) {
      const id = match[1];
      if (m === "GET") {
        if (!who.roles.some((r) => ["loan_officer", "credit_manager", "auditor"].includes(r))) return err(res, 403, "forbidden", "Not allowed.");
        if (id === "acc-pending") return err(res, 503, "limit_policy_missing", "No limit policy is published.");
        return LIMITS[id] ? send(res, 200, { ...limitView(id), history: LIMITS[id].history }) : err(res, 404, "not_found", "No limit.");
      }
      if (m === "POST" && match[2]) {
        if (!who.roles.includes("credit_manager")) return err(res, 403, "forbidden", "Credit managers only.");
        if (id === who.id) return err(res, 403, "forbidden", "You cannot adjust your own limit.");
        if (!req.headers["idempotency-key"]) return err(res, 422, "validation_error", "Idempotency-Key required.");
        const reason = String(body.reason ?? "").trim();
        if (reason.length < 5 || reason.length > 500) return err(res, 422, "validation_error", "reason must be 5-500 characters");
        if (!/^\d+$/.test(String(body.limit)) || BigInt(body.limit) > 5000000n) return err(res, 422, "validation_error", "limit must be 0 to the highest product maximum");
        const l = LIMITS[id];
        if (!l) return err(res, 404, "not_found", "No limit.");
        l.history.unshift({ at: iso(Date.now()), from_limit: l.limit, to_limit: String(body.limit), cause: "manual", actor_id: who.id, reason });
        Object.assign(l, { limit: String(body.limit), level: null, source: "manual" });
        return send(res, 200, limitView(id));
      }
    }
    if (p === "/v1/limit-policies" && m === "GET") return send(res, 200, POLICIES);
    if (p === "/v1/limit-policies" && m === "POST") {
      if (!who.roles.includes("product_manager")) return err(res, 403, "forbidden", "Product managers only.");
      const draft = { version: POLICIES.length + 1, status: "draft", ...body, author_id: who.id, approver_id: null, created_at: iso(Date.now()), published_at: null };
      POLICIES.push(draft);
      return send(res, 201, draft);
    }
    match = p.match(/^\/v1\/limit-policies\/(\d+)(\/publication)?$/);
    if (match) {
      const pol = POLICIES.find((x) => x.version === Number(match[1]));
      if (!pol) return err(res, 404, "not_found", "No such policy.");
      if (!req.headers["idempotency-key"]) return err(res, 422, "validation_error", "Idempotency-Key required.");
      if (m === "PATCH") {
        if (pol.author_id !== who.id) return err(res, 403, "forbidden", "Only the author may edit a draft.");
        Object.assign(pol, body);
        return send(res, 200, pol);
      }
      if (m === "POST" && match[2]) {
        if (!who.roles.includes("product_approver") || pol.author_id === who.id) return err(res, 403, "forbidden", "A different product approver must publish.");
        for (const x of POLICIES) if (x.status === "published") x.status = "retired";
        Object.assign(pol, { status: "published", approver_id: who.id, published_at: iso(Date.now()) });
        return send(res, 200, pol);
      }
    }

    // Portfolio and support (ADR 0016)
    if (m === "GET" && p === "/v1/portfolio") {
      if (!who.roles.some((r) => ["loan_officer", "credit_manager", "operations", "auditor"].includes(r))) return err(res, 403, "forbidden", "Not allowed.");
      return send(res, 200, PORTFOLIO);
    }
    if (p.startsWith("/v1/support/") && !who.roles.some((r) => SUPPORT_READERS.includes(r))) return err(res, 403, "forbidden", "Not allowed.");
    if (m === "GET" && p === "/v1/support/tickets") {
      const status = q.get("status");
      const items = TICKETS.filter((t) => !status || t.status === status).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).map(ticketView);
      return send(res, 200, { items, next_cursor: null });
    }
    match = p.match(/^\/v1\/support\/tickets\/([^/]+)(\/messages|\/status)?$/);
    if (match) {
      const t = TICKETS.find((x) => x.id === match[1]);
      if (!t) return err(res, 404, "not_found", "No such ticket.");
      if (m === "GET" && !match[2]) {
        if (!who.roles.every((r) => r === "auditor")) t.staff_unread_count = 0;
        return send(res, 200, { ...ticketView(t), messages: t.messages });
      }
      if (m === "POST" && who.roles.every((r) => r === "auditor")) return err(res, 403, "forbidden", "Auditors read only.");
      if (m === "POST" && match[2] === "/messages") {
        if (t.status === "closed") return err(res, 409, "support_ticket_closed", "The ticket is closed.");
        const msg = { id: `s-${Date.now()}`, author: "staff", author_name: who.name, body: String(body.body ?? "").trim(), created_at: iso(Date.now()) };
        t.messages.push(msg);
        t.status = "answered";
        t.updated_at = msg.created_at;
        return send(res, 201, msg);
      }
      if (m === "POST" && match[2] === "/status") {
        t.status = body.status;
        t.updated_at = iso(Date.now());
        return send(res, 200, ticketView(t));
      }
    }

    // Customers, their loans and data requests (staff reads; customer 360)
    const CUSTOMER_READERS = ["loan_officer", "credit_manager", "operations", "auditor"];
    if (p.startsWith("/v1/customers") && !who.roles.some((r) => CUSTOMER_READERS.includes(r))) return err(res, 403, "forbidden", "Not allowed.");
    if (m === "GET" && p === "/v1/customers") {
      const text = (q.get("query") ?? "").toLowerCase();
      const items = CUSTOMERS.filter((c) => !text || `${c.full_name} ${c.email} ${c.sign_in_phone}`.toLowerCase().includes(text)).map((c) => ({
        id: c.id,
        full_name: c.full_name,
        phone: c.sign_in_phone,
        identity_status: c.identity.status,
        created_at: c.created_at,
      }));
      // Cursor = offset, like the real API's opaque cursor; newest first.
      const limit = Number(q.get("limit") ?? 20);
      const start = Number(q.get("cursor") ?? 0);
      const page = items.slice(start, start + limit);
      return send(res, 200, { items: page, next_cursor: start + limit < items.length ? String(start + limit) : null });
    }
    match = p.match(/^\/v1\/customers\/([^/]+)$/);
    if (m === "GET" && match) {
      const c = CUSTOMERS.find((x) => x.id === match[1]);
      if (c && who.roles.includes("operations") && FULL_PHONES[c.id]) return send(res, 200, { ...c, sign_in_phone: FULL_PHONES[c.id], mobile_money_number: FULL_PHONES[c.id] });
      if (c) return send(res, 200, c);
      // Loan-book borrowers without a full profile are answered further down.
      if (!NAMES[match[1]]) return err(res, 404, "not_found", "customer not found");
    }
    if (m === "GET" && p === "/v1/data-requests") {
      if (!who.roles.some((r) => ["admin", "operations", "auditor"].includes(r))) return err(res, 403, "forbidden", "Not allowed.");
      return send(res, 200, DATA_REQUESTS);
    }
    // Loans, payments, late payers (staff reads of the loan book) and the audit log
    if ((p === "/v1/loans" || p.startsWith("/v1/loans/") || p === "/v1/payments" || p === "/v1/collections") && !who.roles.some((r) => LOAN_READERS.includes(r))) return err(res, 403, "forbidden", "Not allowed.");
    if (m === "GET" && p === "/v1/loans") {
      const status = q.get("status");
      const borrower = q.get("borrower_id");
      return send(res, 200, LOANS.filter((l) => (!status || l.status === status) && (!borrower || l.borrower_id === borrower)));
    }
    match = p.match(/^\/v1\/loans\/([^/]+)(\/payout|\/payments\/([^/]+)\/reconcile)?$/);
    if (match) {
      const l = LOANS.find((x) => x.id === match[1]);
      if (!l) return err(res, 404, "not_found", "No such loan.");
      if (m === "GET" && !match[2]) return send(res, 200, loanDetail(l));
      if (m === "POST" && !who.roles.includes("operations")) return err(res, 403, "forbidden", "Operations only.");
      if (m === "POST" && match[2] === "/payout") return err(res, 422, "invalid_request", "payouts are switched off; a human must approve enabling them");
      if (m === "POST" && match[3]) {
        const pay = l.payments.find((x) => x.id === match[3]);
        if (!pay) return err(res, 404, "not_found", "No such payment.");
        // Answer as if the provider confirmed it, without changing the fixture (runs stay repeatable).
        return send(res, 200, loanDetail({ ...l, payments: l.payments.map((x) => (x.id === pay.id ? { ...x, status: "succeeded", updated_at: iso(Date.now()) } : x)) }));
      }
    }
    if (m === "GET" && p === "/v1/payments") {
      const status = q.get("status");
      const kind = q.get("kind");
      return send(res, 200, { items: allPayments().filter((x) => (!status || x.status === status) && (!kind || x.kind === kind)), next_offset: null });
    }
    if (m === "GET" && p === "/v1/collections") {
      const items = LOANS.filter((l) => l.status === "active" && l.days_overdue > 0)
        .sort((a, b) => b.days_overdue - a.days_overdue)
        .map((l) => ({ loan_id: l.id, borrower_id: l.borrower_id, currency: "UGX", days_overdue: l.days_overdue, bucket: bucketOf(l.days_overdue), amount_overdue: l.amount_overdue, balance: l.balance, next_due_date: l.next_due_date, next_due_amount: l.next_due_amount, pay_to: l.pay_to }));
      return send(res, 200, { items, next_offset: null });
    }
    match = p.match(/^\/v1\/customers\/([^/]+)$/);
    if (m === "GET" && match && NAMES[match[1]]) {
      const id = match[1];
      return send(res, 200, { id, full_name: NAMES[id], email: null, sign_in_phone: PHONES[id], mobile_money_number: PHONES[id], active: true, created_at: iso(now - 200 * D), last_sign_in_at: iso(now - 1 * D), onboarding_completed_at: iso(now - 200 * D), profile: null, identity: null, identity_history: [], consents: [], marketing_opt_in: false, referral_code_used: null, referred: [] });
    }
    if (m === "GET" && p === "/v1/audit-log") {
      if (!who.roles.some((r) => ["auditor", "admin", "credit_manager"].includes(r))) return err(res, 403, "forbidden", "Not allowed.");
      const account = q.get("account_id");
      return send(res, 200, { items: AUDIT.filter((e) => !account || e.account_id === account), next_cursor: null });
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
