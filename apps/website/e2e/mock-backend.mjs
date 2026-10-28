// Test-only stand-in for the FastAPI lending backend (the real quote/products endpoints are built
// in parallel). It serves the MVP contract shapes with the working pricing default: 2.5%/month,
// reducing balance, instalments rounded up to whole UGX, interest rounded half-up per month, last
// instalment absorbs the difference, first due date one calendar month after the quote date.
// Pinned: 1,000,000 x 6 months -> 6 x 181,550, total 1,089,300.
import { createServer } from "node:http";

const PORT = Number(process.argv[2] ?? 3199);

export const PRODUCT = {
  product_id: "personal-loan",
  version: 1,
  currency: "UGX",
  min_amount: "100000",
  max_amount: "5000000",
  term_unit: "month",
  allowed_terms: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  repayment_style: "monthly_instalments",
  monthly_interest_rate: "2.5000",
  annual_interest_rate: "30.0000",
  interest_basis: "reducing",
  fees: [],
  published_at: "2026-10-01T06:00:00Z",
};

// Placeholder "Quick loan" seed product from the contract (days, one payment). Fixture, not pricing.
export const QUICK = {
  product_id: "quick-loan",
  version: 1,
  currency: "UGX",
  min_amount: "50000",
  max_amount: "2000000",
  term_unit: "day",
  allowed_terms: [7, 14, 30],
  repayment_style: "single",
  monthly_interest_rate: "2.5000",
  annual_interest_rate: "30.0000",
  interest_basis: "flat",
  fees: [],
  published_at: "2026-10-01T06:00:00Z",
};

function addMonths(date, months) {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, date.getUTCDate()));
  return d.toISOString().slice(0, 10);
}

// Integer shillings throughout; the rate is applied as 25/1000 so every product is exact.
function quote(amount, term, now = new Date()) {
  const principal = Number(amount);
  const factor = 1 - Math.pow(1.025, -term);
  const instalment = Math.ceil((principal * 0.025) / factor - 1e-9);
  let balance = principal;
  let interestTotal = 0;
  const instalments = [];
  for (let n = 1; n <= term; n += 1) {
    const interest = Math.floor((balance * 25 + 500) / 1000);
    const amountDue = n < term ? instalment : balance + interest;
    const principalPart = amountDue - interest;
    balance -= principalPart;
    interestTotal += interest;
    instalments.push({
      number: n,
      due_date: addMonths(now, n),
      principal: String(principalPart),
      interest: String(interest),
      amount: String(amountDue),
    });
  }
  return {
    product_id: PRODUCT.product_id,
    product_version: PRODUCT.version,
    currency: "UGX",
    principal: String(principal),
    amount_received: String(principal),
    fees: [],
    total_interest: String(interestTotal),
    total_repayable: String(principal + interestTotal),
    total_cost_of_credit: String(interestTotal),
    term,
    term_unit: "month",
    monthly_interest_rate: PRODUCT.monthly_interest_rate,
    annual_interest_rate: PRODUCT.annual_interest_rate,
    interest_basis: "reducing",
    first_due_date: instalments[0].due_date,
    instalments,
    quoted_at: now.toISOString(),
  };
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

createServer((req, res) => {
  if (req.url === "/health") return send(res, 200, { ok: true });
  if (req.method === "GET" && req.url === "/v1/loan-products/published") return send(res, 200, [QUICK, PRODUCT]);
  if (req.method === "POST" && req.url === "/v1/loan-quotes") {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return send(res, 422, { error: "invalid_request", detail: "Send a JSON body." });
      }
      const amount = Number(body.amount);
      const term = Number(body.term);
      if (!/^\d+$/.test(String(body.amount)) || amount < 100000 || amount > 5000000) {
        return send(res, 422, {
          error: "amount_out_of_range",
          detail: "Choose an amount between UGX 100,000 and UGX 5,000,000.",
        });
      }
      if (body.term_unit !== "month" || !PRODUCT.allowed_terms.includes(term)) {
        return send(res, 422, { error: "term_not_allowed", detail: "Choose one of the product's terms." });
      }
      return send(res, 200, quote(body.amount, term));
    });
    return;
  }
  send(res, 404, { error: "not_found", detail: req.url });
}).listen(PORT, () => console.log(`mock backend on ${PORT}`));
