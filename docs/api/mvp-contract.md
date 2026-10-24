# MVP API contract

Types: `packages/api-types/src/index.ts`. Amounts are decimal strings in UGX; timestamps are ISO 8601 UTC; dates are `YYYY-MM-DD`. Errors use `{error, detail}` with 401/403/404/409/422; FastAPI schema validation errors use `{detail: [...]}`. All state-changing calls require an `Idempotency-Key` header (8–128 characters).

**Endpoints (all under the existing `/v1`; auth via current dev headers):**

| Method + path | Who | Body → Response |
|---|---|---|
| `GET /v1/loan-products/published` | public | → `PublishedProduct[]` (open for applications only) |
| `POST /v1/loan-quotes` | public | `{product_id, product_version, amount, term_months}` → `Quote` |
| `POST /v1/loan-applications` | borrower | existing + `applicant: ApplicantProfile` → `ApplicationView` |
| `GET /v1/me/loan-applications?cursor&limit` | borrower | → `Page<ApplicationView>` |
| `GET /v1/loan-applications?status&assignee&cursor&limit` | loan_officer, credit_manager, auditor | → `Page<ApplicationView>` |
| `POST /v1/loan-applications/{id}/assignment` | loan_officer (self), credit_manager (anyone) | `{assignee_id}` + Idempotency-Key → `ApplicationView` |
| `POST /v1/loan-applications/{id}/decision` | loan_officer, credit_manager | `{outcome, reason_codes: string[1..4], note}` + Idempotency-Key → `ApplicationView` (approve issues offer) |
| `POST /v1/loan-applications/{id}/offer/acceptance` | borrower (owner) | `{quote_total_repayable, confirmation_text}` + Idempotency-Key → `ApplicationView` |
| `GET /v1/loan-applications/{id}/activity` | staff | → `ActivityItem[]` |
| `GET /v1/reason-codes` | staff | → `ReasonCode[]` |
| `GET /v1/origination/metrics` | staff | → `OriginationMetrics` |
| `GET /v1/me` | any authenticated | → `Me` |
| `GET/POST/PATCH /v1/loan-products…` | product_manager, product_approver | per Task B3 |

Borrower-facing responses never include `decision.actor_id` or `decision.note`.
