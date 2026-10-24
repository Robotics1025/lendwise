# Zenka frontend design: website, borrower portal, admin console, Flutter app

- Status: Draft for product-owner approval
- Date: 2026-10-24
- Inputs: product owner's reference mockups (Zenka marketing site, borrower dashboard, admin
  dashboard, mobile view); research in `docs/research/2026-10-24-lending-websites.md`,
  `docs/research/2026-10-24-east-africa-digital-lenders.md`,
  `docs/research/2026-10-24-lending-dashboards.md`; existing apps `apps/borrower-web` and
  `apps/admin-web`; backend API in `backend/src/lending/*/presentation`.

## 1. Intent

Zenka is a Ugandan digital lender: borrowers apply online, receive money on MTN MoMo or Airtel
Money, and repay by mobile money. The frontend must make Zenka feel modern and exciting (the
product owner wants it "good, better and fascinating") while being the most honest lender in the
market about cost. Research shows Ugandan borrowers choose lenders on speed and ease of repayment,
that most competitors fail to disclose total cost, and that regulators are actively prosecuting
lenders for misleading claims and data abuse. Zenka's edge is: **fast, beautiful, and
transparent to the shilling.**

The reference mockups set the visual direction (dark hero, bright green actions, clean
white cards, sidebar dashboards, mobile bottom tabs). The research sets the content and the rules.
Where they conflict, the research wins.

## 2. Goals, non-goals, anti-goals

**Goals**
1. A marketing website that converts by letting people see exactly what a loan costs before
   giving any personal data.
2. A borrower portal whose home answers "what do I owe, when, and how do I pay" in one glance.
3. An admin console built around the officer's work queue and a defensible decision record.
4. One visual language across web and the later Flutter app.
5. Fast on cheap Android phones over 3G, and usable by people who are not confident readers.

**Non-goals (this round)**
- USSD channel (noted as important; separate project).
- Luganda/Swahili translations (structure for them now, translate later).
- Loan servicing, payments, collections, reconciliation and portfolio analytics screens beyond
  their navigation slots — the backend modules do not exist yet (§9).

**Anti-goals: the design fails if it**
- shows testimonials, customer counts, ratings, awards, certifications, press logos or any number
  that is not real and verifiable (product owner instruction; UMRA GL 21);
- uses "approved", "pre-approved" or "guaranteed" before a real decision exists;
- hides any fee, or shows the rate more prominently than the total cost;
- uses red, countdowns or shaming language anywhere except a genuinely overdue payment;
- asks for contacts, SMS, call logs, photos or location (UMRA GL 9(3); Google Play policy);
- ships a page over ~300 KB on first load, or blocks content behind animation.

## 3. Constraints

- **Regulatory (all need counsel confirmation; see research docs):** regulator statement and
  licence number on every page and ad; rate per year and per month with flat/reducing basis; total
  cost of credit and full fee schedule before acceptance; no compound or default-rate interest;
  late-penalty cap; early-repayment right; 30-day complaints with UMRA escalation; receipt for every
  payment; data-protection registration number. The 2.8%/month money-lender cap (Legal Notice,
  Nov 2024) is under court challenge — treat it as binding.
- **Devices and network:** ~34–38% smartphones, expensive data. Server-rendered HTML, minimal JS,
  no third-party trackers by default, images in AVIF/WebP with explicit dimensions.
- **Accessibility:** WCAG 2.2 AA. Contrast ≥ 4.5:1 for text, visible focus, targets ≥ 44 px on
  touch, zoom never disabled, `prefers-reduced-motion` honoured, colour never the only signal.
- **Stack:** Next.js 15 App Router + TypeScript + Tailwind (existing apps). Server-side proxy
  pattern stays: browsers never call the FastAPI backend directly.
- **Data honesty:** no hard-coded sample data in production builds. Fixtures exist only in tests
  and a dev-only preview route.

## 4. Decided by the product owner

- Brand working name **Zenka** (to be confirmed). Visual direction from the reference mockups.
- Remove all testimonials, customer numbers and awards.
- Ground the design in research of real lenders, not just the reference.
- Surfaces: marketing website, borrower dashboard, admin dashboard, and a Flutter app.
- Mobile money integrations shown as MTN MoMo and Airtel Money (via Flutterwave, per ADR 0004).

## 5. Design system (my calls, changeable)

**Colour tokens.** The product owner chose green, set up like Mailtrap's palette (deep navy base,
mint-green action colour, warm coral accent; values taken from mailtrap.io's page source).
Semantic CSS variables; components never use raw hex. Contrast ratios computed (WCAG).

| Token | Value | Use | Contrast |
|---|---|---|---|
| `brand-navy` | `#07213C` | Hero, footer, admin sidebar backgrounds | white text 16.3:1 |
| `brand-navy-2` | `#1A2E44` | Raised dark surfaces (cards on dark) | white 13.8:1, mint 6.9:1 |
| `brand-mint` | `#22D172` | Primary button fill and highlights **on dark**; button text is `brand-navy` | navy on mint 8.1:1 |
| `brand-mint-hover` | `#20B967` | Pressed/hover state of mint fills | — |
| `brand-green-text` | `#0E7A43` | Green text and links **on white** (mint on white is only 2.0:1 — never use it for text on light) | 5.4:1 |
| `accent-coral` | `#F59565` | Sparing highlight (calculator emphasis, illustrations), never for status | on navy 7.3:1 |
| `surface` / `surface-raised` | `#FFFFFF` / `#F5F7FA` | Page and card backgrounds | — |
| `text` / `text-muted` | `#07213C` / `#4B5A6B` | Body and secondary text on light | ≥ 4.5:1 |
| `text-on-dark-muted` | `#C7D0DA` | Secondary text on navy | 10.4:1 |
| `info` | `#2563EB` | Neutral status (in review, pending) | — |
| `warning` | `#B45309` | Due soon (with icon + label) | — |
| `danger` | `#B91C1C` | Overdue only (with icon + label) | — |

Dark-mode values are defined alongside for the admin console (light default, dark toggle).
All borrower surfaces use Zenka green (product owner confirmed; the reference's blue is dropped,
kept only as the `info` status colour).

**Typography:** IBM Plex Sans (finance-oriented, good numerals), self-hosted via `next/font`,
Latin subset, weights 400/500/600/700. Tabular numerals for every money value. Base 16 px,
line-height 1.5, scale 12/14/16/18/24/32/48/64. Sentence case headings (no all-caps).

**Shape and depth:** 8 px spacing grid; radius 12 px cards, 10 px buttons, 999 px chips; one
soft shadow scale (3 levels). Icons: Lucide, 1.75 px stroke, never emoji.

**Components:** shadcn/ui primitives themed with the tokens; shared money/date formatters
(`en-UG`, UGX, no decimals; dates as "25 Oct 2026" plus relative "in 5 days"; times in EAT).

**Motion ("fascinating" without cost):**
- Hero: an animated phone mockup (inline SVG/CSS, no video) that plays the real journey — enter
  amount → see total → "UGX 750,000 sent to MTN 07xx" SMS → repayment receipt. Loops slowly,
  pauses off-screen, static under reduced motion.
- Calculator outputs tween numbers in ≤ 200 ms.
- Sections fade/slide in once on scroll (IntersectionObserver + CSS, 30–50 ms stagger).
- Subtle animated gradient glow behind the hero. No carousels, no parallax, no auto-rotating text.
- All motion uses transform/opacity only. CSS-first; no animation library on the website.

**Design tokens shared with Flutter:** tokens live once in `packages/design-tokens/tokens.json`;
a small script generates the CSS variables for the web apps and a Dart `ThemeData` file for
Flutter.

## 6. Marketing website (new app: `apps/website`)

Static/server-rendered Next.js, budget ≤ 300 KB first load, calculator JS ≤ 15 KB. Sections
in order (from research §4 of the websites report, adapted to the reference look):

1. **Regulatory strip:** "Zenka [Legal Name] Ltd is licensed by UMRA, Licence No. [TBC]".
2. **Header:** logo, Home · How it works · Loans · Fees · Help; "Sign in" and primary
   "Check your loan cost". Mobile: menu sheet, sticky bottom CTA.
3. **Hero (deep navy with mint accents, Mailtrap-style):** headline about the job, e.g. "Borrow UGX 100,000 –
   5,000,000. Straight to your mobile money."; subhead with rate per month and per year and term
   range; CTA "Check your loan cost"; line under CTA explaining when a credit check happens.
   Right side: the animated phone mockup (§5) instead of a stock photo plus fake stats card.
   The reference's checklist card stays, with only true statements (loan range, flexible terms,
   no hidden fees, money to MoMo/Airtel).
4. **Loan cost calculator (centrepiece):** amount slider + numeric field, term chips; outputs
   in this order: **total you repay**, amount received on mobile money, instalment × count, each
   fee in UGX, total interest, rate per month and per year with basis, first due date;
   expandable schedule. "Rates as of [date]". Values come from the published loan product
   (loan_products context) through the proxy; until that endpoint exists, from a config file
   flagged as placeholder.
5. **Loan types** (reference's icon row): Personal loans, Business loans, Mobile money
   disbursement, Transparent terms — each links to its section.
6. **Business line of credit** feature block (reference layout, photo placeholder).
7. **How it works:** 4 steps including repayment, with a mock receipt SMS.
8. **Who can apply:** eligibility tiles (age, NIN, registered mobile money line, income).
9. **Fees, all of them:** full table plus "we never charge" list.
10. **What we will never do:** never read contacts/SMS/call logs, never message family or
    friends, agents named in advance, never ask for your PIN. Replaces testimonials.
11. **Security explained:** concrete, verifiable statements; how to spot fake Zenka agents.
12. **If you have trouble repaying:** hardship route, late-payment rules and caps.
13. **Complaints:** channels, 30-day commitment, UMRA escalation.
14. **FAQ** grouped by topic, using native `<details>`.
15. **Footer:** legal entity, company number, UMRA licence, PDPO registration, address, Key
    Facts and policy links, "Loans subject to affordability assessment", rates date.

Placeholders appear as visible `[TBC]` tokens in a single `content/legal.ts` file so nothing
ships half-filled by accident; a build check fails a production build while any `[TBC]` remains.
Photos are placeholders until licensed images are supplied.

## 7. Borrower portal (redesign of `apps/borrower-web`)

Keeps the existing proxy, idempotency and money-handling code; replaces layout and visuals.
Desktop: left rail (reference). Mobile: bottom tabs **Home · Loans · Pay · Help**, profile behind
the header avatar.

| Screen | Contents | Backend |
|---|---|---|
| Home (no loan) | Application status card with stepper (Submitted → In review → Decision → Disbursed), or "Check your loan cost" CTA | exists + `GET /v1/me/loan-applications` |
| Apply | Product (published version) → amount/term with live total-cost breakdown → Key Facts screen with total repayable largest, active confirmation ("I understand I will repay UGX X by DATE") → submit | exists + published products list |
| Application status | Stepper; on rejection, plain-language reasons from reason codes and next steps | exists + reason codes |
| Home (active loan) | Next payment card (amount, due date absolute + relative, status chip, **Pay now**), repaid progress bar, pending-payment banner, "Need help paying?" | **servicing module — later** |
| Loans, Pay, payoff, documents | Per research §4.1 of the dashboards report | **later** |
| Help | FAQ, contact (call, WhatsApp), complaint, "Regulated by UMRA" | static |

Screens whose backend does not exist are built as navigation slots with an honest empty state
("Your loan details will appear here once your loan is active"), not fake numbers. The
reference's Airtel Money status card becomes "Your mobile money number" (verified line, change
request) — there is no connected-wallet concept in the backend.

## 8. Admin console (redesign of `apps/admin-web`)

Dark `brand-navy` sidebar (reference), light content area by default, dark toggle.
Navigation: Home · Applications · Loans · Collections · Payments · Portfolio · Products ·
Customers · Audit log · Admin. Slots without backend support show "Coming in phase N".
Top bar: global search, task count, user and role.

| Screen | Contents | Backend |
|---|---|---|
| Applications queue | Saved views (My queue, Unassigned, Due today, Decided), one-row filters, SLA chip, assignee, bulk **assign** only (no bulk approve — ADR 0005) | list + assignment (new) |
| Application decision | Header (amount, term, product version, submitted, SLA); tabs: Overview, KYC, Affordability, Documents, Activity; fixed decision panel: Approve/Reject, up to 4 reason codes + note, confirmation dialog (existing) | reason codes, activity (new) |
| Products | Versions table, draft/revise form, "awaiting checker" view, publish showing checker identity | products HTTP (new; service exists) |
| Home v0 | Open applications, SLA breaches, approval rate, median and p90 time to decision, applications per day (line) | origination read model (new) |
| Portfolio (reference charts) | Disbursed, PAR30/90, collections rate, status distribution, disbursements by month | **later** (needs servicing/payments) |

Charts follow the `dataviz` skill (tables available for every chart, direct labels, accessible
palette). KPI definitions per dashboards research §3.4 (PAR by outstanding principal, not count).

## 9. Backend work this design depends on

MVP (needed for §6–§8 to be real, not placeholders):
1. `GET /v1/loan-products/published` and products admin HTTP for the existing service.
2. `GET /v1/me/loan-applications` (borrower) and `GET /v1/loan-applications?…` (officer list,
   keyset pagination, filters, SLA fields).
3. Assignment endpoint; reason-code catalogue; decision body `{outcome, reason_codes[], note}`.
4. Per-application activity from outbox events.
5. Hide `decision.actor_id` from borrowers (privacy finding from the borrower-web build).
6. Real authentication and roles (replacing dev header auth) before any non-local deployment.

Later phases: loan servicing, disbursement, payments, payoff quotes, reconciliation, reporting.

## 10. Flutter app (after web MVP)

Same journey and tokens as the borrower portal; bottom tabs Home · Loans · Pay · Help; English
first with Luganda structure; no contacts/SMS/location permissions; Google Play's personal-loan
rules (max APR and worked example in the listing; no loans repaid in full within 60 days) must be
resolved by product before store submission. Talks to the same backend API through a
mobile-specific auth flow (to be designed with real auth).

## 11. Build order

1. Design tokens package + shared primitives (both web apps + website).
2. Marketing website (no new backend needed; calculator uses placeholder config).
3. Backend MVP endpoints (§9 items 1–5) — parallel with step 2.
4. Admin console redesign: queue, decision screen, products.
5. Borrower portal redesign: apply with Key Facts, status, home (no-loan state), help.
6. Real auth (§9 item 6).
7. Flutter app.

## 11a. Decisions made after the builder review (my calls unless marked)

1. **The backend computes every loan figure.** A new `POST /v1/loan-quotes` (amount, term,
   product version → instalments, schedule, fees, totals, rates per month and per year, basis,
   first due date) is the single source of truth. The website calculator, Apply and Key Facts all
   call it; the browser never holds the lending formula. The calculator renders a server-computed
   default quote so it works without JavaScript. The loan product model gains an explicit
   `interest_basis` and stores the monthly rate as entered. **Formula, rounding and first-due-date
   rules are owner decisions (see §13).**
2. **Two-step disclosure.** Apply shows a non-binding cost preview before submit. After approval,
   the borrower receives a **binding offer** (Key Facts) and must actively accept it before
   disbursement. Acceptance is stored server-side with the exact quote, product version, the text
   shown and a timestamp. New application states: `submitted → in_review → approved (offer
   issued) → offer_accepted → disbursed`, plus `rejected`, `offer_expired`. Borrower stepper
   follows these states.
3. **KYC and affordability in MVP are self-declared.** Apply collects at most 8 fields (NIN, date
   of birth, mobile money number, income source, monthly income, existing loans, purpose, weekly
   affordable repayment) into a new `customers` context. The officer's KYC/Affordability tabs show
   these clearly labelled "Self-declared — not verified". NIRA verification, phone-name lookup and
   documents come later behind a vendor. Requires a data-protection review before real users.
4. **Backend endpoints are in scope.** Backend agents build §9 items with domain, integration and
   permission tests per AGENTS.md; API shapes are agreed first as OpenAPI so frontend work runs in
   parallel against the contract.
5. **Products on the site** show only products that exist in the product catalogue. The
   "Business line of credit" section is cut until a revolving product is modelled (owner to
   confirm launch products, §13).
6. **Reason codes:** I draft a catalogue (code, internal label, borrower-facing wording) as a
   reviewable file; it is policy and needs owner/compliance approval before use. The officer's
   free-text note is internal only and never shown to the borrower.
7. **Staff roles (initial):** `loan_officer` (review, decide within limits), `credit_manager`
   (checker, reassign, override queue), `product_manager` (draft products), `product_approver`
   (publish), `operations` (payments, reconciliation — later), `auditor` (read-only, audit log),
   `admin` (users and roles). Dev sign-in lets you pick any of these until real auth exists.
8. **SLA** is configuration, default 24 business hours (Mon–Fri 08:00–17:00 EAT). "In review"
   starts when an application is assigned.
9. **Repo becomes an npm workspace** (root `package.json` with `apps/*` and `packages/*`), one
   lockfile; CI updated accordingly.

## 12. Left to the builder

Exact component breakdown, file layout inside each app, chart library choice within the dataviz
guidance, copywriting polish within the rules above, test strategy (each app keeps lint, tsc,
unit tests, Playwright at 360 px and desktop, and adds axe accessibility checks and a page-weight
budget check for the website).

## 13. Open questions (owner/counsel)

The developer builds for a business client; these go to the client via
`docs/client-questions.md`. Every answer is a configuration value, so building proceeds on the
working defaults below.


1. Confirm brand name and legal entity; licence type (money lender vs other) and licence number.
2. Real rate, fees and product limits. **Working default until decided:** 2.5%/month on a reducing
   balance, monthly equal instalments, each instalment rounded up to the whole shilling with the
   last instalment absorbing the difference, first due date one month after disbursement, no fees.
3. Which products launch (personal only, or personal + business; any line of credit)?
4. Approval of the reason-code catalogue wording.
5. Is any "processing fee" lawful under Tier 4 Act s.96?
6. Languages at launch (English only vs English + Luganda).
7. Licensed photography or illustration style for people imagery.
