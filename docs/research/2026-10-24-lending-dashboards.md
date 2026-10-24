# Lending dashboards research: borrower self-service and lending-ops console

Date: 2026-10-24
Scope: UX research to inform the "Zenka" borrower dashboard (web plus mobile) and the internal admin console for a Ugandan digital lender (UGX, mobile money).
Method: desk research with WebSearch and WebFetch on vendor help centres, product docs, open-source code, regulators and practitioner writing. The `agent-browser` CLI is not installed on this machine, so no JS-heavy pages were driven live. The Mifos demo (https://demo.mifos.community) and Dribbble shots were therefore not inspected visually. Chart guidance follows the local `dataviz` skill (form-first, one axis, status colours reserved, icon plus label, table fallback).

How to read the evidence:
- **[Doc]** means official product documentation or a help centre. It describes real, shipped behaviour.
- **[Vendor]** means marketing copy. Treat it as a claim, not as verified behaviour.
- **[3P]** means third-party commentary.
- **[Concept]** means a design-portfolio shot, not a shipped product.
- **[Rec]** means our own recommendation or synthesis, with no external source.

---

## 1. Key takeaways

1. **The borrower home answers one question: "What do I owe, and by when?"** In the real products (SoFi, Upstart, Revolut, LendFoundry's portal), next payment, due date and a single primary action ("Make a payment" / "Repay") lead the home screen. Payoff, schedule and documents are one tap deeper. Sources are in section 2.
2. **Payment state has to be explicit, because mobile money is asynchronous.** An MTN MoMo "request to pay" returns 202 Accepted, which only means the request was received. The final result arrives later by callback or polling ([3P] https://pypi.org/project/ugmobilemoney/0.0.2/, https://mctaba.com/learn/uganda/momo-api-integration-uganda). Branch users are told to wait 15 minutes and not to pay twice ([3P] https://paybillke.com/guides/how-to-repay-branch-loan-via-mpesa). The UI needs a "Pending confirmation" state, plus a guard against paying twice.
3. **Ops consoles are queue-first, not chart-first.** Mambu's landing dashboard is built from widgets such as "Your Tasks", "Upcoming Repayments" and "Indicators", with saved custom views per menu item ([Doc] https://support.mambu.com/navigating-in-mambu, https://docs.mambu.com/docs/menu-items/). Mifos puts a Checker Inbox with bulk Approve and Disburse in the sidebar ([Doc] https://docs.mifos.org/mifosx/user-manual/side-bar-features/checker-inbox-and-tasks). Pipefy separates three SLA states: Overdue, Late (per phase) and Expired (whole pipe) ([Doc] https://help.pipefy.com/en/articles/625596-pipe-alerts, https://pipefy.com/deadline-sla-tracking).
4. **The underwriting screen is "one screen, score on top, tabs on the right, decide at the top".** Turnkey Lender puts an aggregate creditworthiness metric at the top and shows matched decision rules. Tabs cover rating, details, contacts, documents and credit history, and the actions are Reject, Reprocess and Approve ([Vendor] https://www.turnkey-lender.com/blog/how-to-make-decisions-on-loan-applications-with-turnkey-lender/).
5. **PAR is balance-weighted, not a count of loans.** PAR30 = outstanding principal of loans with an instalment more than 30 days overdue, divided by the gross outstanding portfolio. CGAP calls PAR30 the most common indicator of MFI portfolio health ([3P citing CGAP] https://www.cgap.org/blog/microfinance-and-covid-19-is-insolvency-on-horizon, https://www.brytsoftware.com/what-portfolio-at-risk-measures/). A count-based delinquency rate must carry a different label.
6. **Reason codes must be the real reasons.** CFPB Circular 2023-03 says the reasons given must be the principal reasons actually considered. Checking the "closest" box on a list does not comply ([Doc] https://consumerfinance.gov/compliance/circulars/circular-2023-03-adverse-action-notification-requirements-and-the-proper-use-of-the-cfpbs-sample-forms-provided-in-regulation-b). This is a US rule, but it is a sound pattern for a Ugandan lender too. Our free-text `reason` field should become a code plus a note.
7. **Uganda context changes the borrower UX.** Only about 36-38% of mobile subscriptions are smartphones (UCC, Q4 2024 and Q4 2025, via https://pctechmag.com/2026/08/can-device-financing-solve-the-problem-of-smartphone-penetration/). USSD dominates mobile money ([3P] https://www.imarcgroup.com/uganda-mobile-money-market). The UMRA digital lending guidelines (2024) require the app to state that it is operated by a UMRA-regulated company, and they target high charges and aggressive collection ([3P] https://umra.go.ug/digital-lending-guidelines/, https://ktaadvocates.com/?p=25660, https://www.monitor.co.ug/uganda/news/national/govt-moves-to-tighten-regulation-of-digital-lenders-as-financial-inclusion-rises-5561784). The web dashboard should be light, and SMS plus a USSD-equivalent flow are first-class channels.

---

## 2. Borrower side: what the real products do

### 2.1 Product-by-product findings

| Product | Above the fold / home | Payment flow | Schedule | Payoff | Docs / statements | Autopay | Help / hardship | Evidence |
|---|---|---|---|---|---|---|---|---|
| **SoFi** (personal loan) | A loan card on the member dashboard is the entry point to autopay and payments | Loan, then "Make a payment". A one-time payment does **not** cancel that month's autopay. Autopay posts at 8:00 PST; one-time payments at 18:00 PST. Weekend or holiday due dates roll to the next business day | n/a in sources | "Estimate early payoff" by date, inside Make a payment. The payoff letter is generated there and downloaded from "Loan documents" | "Loan documents" section | Set up from the loan card (amount plus bank). Gives a 0.25% rate discount. Must cancel by the day before the due date. Turning it off re-amortises the loan | Chat or phone | [Doc] https://support.sofi.com/hc/en-us/articles/360047421031-How-do-I-set-up-update-or-cancel-autopay-for-my-Loan , https://support.sofi.com/hc/en-us/articles/40383194005517-How-do-I-make-a-payment-on-my-SoFi-Loan , https://support.sofi.com/hc/en-us/articles/360052815432-Where-do-I-find-the-payoff-amount-for-my-Personal-Loan |
| **Upstart** | Loan card; the primary button sits at the top of the dashboard | "Make a Payment". When AutoPay is on, the label changes to "Schedule Another Payment", so the CTA adapts to state | n/a | A "Repayment" section shows the payoff amount. "Pay Off Loan" shows today's total including accrued interest. It is a caveat-labelled quote: it assumes scheduled payments succeed. No prepayment penalty | n/a | "Manage AutoPay". Changes need 3 business days | Contact servicing | [Doc] https://upstarthelp.upstart.com/loan-payments-autopay/108547-can-i-make-additional-loan-payments , https://upstarthelp.upstart.com/loan-payments-autopay/loan-repayment-options |
| **LendingClub** | "Payment Due Date" section in Member Center. A one-time due-date change is allowed if the account is current | n/a | n/a | n/a | n/a | n/a | Phone | [Doc] https://www.lendingclub.com/help/personal-loan-faq/how-do-i-change-my-due-date |
| **Revolut** (loan) | Loan sits under Accounts, below the balance | Repay, then a choice between "Reduce the loan term" (partial) and "Clear your debt completely". No early-repayment fee. A revised schedule is sent after an early payment | More, then Statement shows the remaining schedule to the final payment | Full settlement option in the same Repay flow | Statement | Auto-debit from the linked account on the due date. Optional back-up card | "Change day" (1st-28th, once per period, only if not overdue) | [Doc] https://help.revolut.com/en-IE/help/credit-products/loans/managing-loan-repayments/ |
| **Tala** (KE, PH) | Limit, due date and repay. "My Tala Status" credit tracking | M-Pesa in app, or Paybill 851900 with the phone number as the account. Full or partial repayment any time | In-app repayment schedule | n/a | n/a | n/a | Borrower picks the due date (up to 61 days). Limit growth is the motivational loop ("double your limit in two months") | [Doc/Vendor] https://tala.co.ke/faqs-jichagulie-due-date/ ; [3P] https://unitq.com/unitq-scorecards/tala |
| **Branch** (KE) | Loan and repay | In-app M-Pesa pull, or Paybill 998608. Both credit the same loan | n/a | n/a | n/a | n/a | If the payment is not reflected after 15 minutes, contact support with the M-Pesa code. Do not pay again | [3P] https://www.kenyans.co.ke/news/37633-branch-loan-how-apply-and-repay-mobile-loans-kenya , https://paybillke.com/guides/how-to-repay-branch-loan-via-mpesa |
| **LendFoundry borrower portal** | Status, transactions, upcoming payments, initiate payment | Initiate payment | n/a | "Instant payoff quotes & statements" | Document upload and management | Reminders for due dates and delinquency | n/a | [Vendor] https://lendfoundry.com/solutions/loan-servicing-software/ |
| **Mifos loan-account dashboard** (ops view, but the same shape a borrower needs) | KPIs: principal, total repaid, outstanding principal, interest charged | n/a | Stacked principal-vs-interest amortisation chart | n/a | n/a | n/a | n/a | [Doc] https://github.com/openMF/web-app/blob/dev/Dashboard.md |
| **Monzo** (money UX, not lending) | Real-time balance. Visibility was framed as reducing money anxiety. The home screen should "always land in the same place" | n/a | n/a | n/a | n/a | n/a | Design work with mental-health research | [3P interview] https://www.designcouncil.org.uk/our-work/projects-programmes/archive/article/monzo-designing-good-mental-health-way-we-bank/ ; https://monzo.com/blog/2019/10/24/whats-next-for-the-new-look-monzo-app |
| **Dribbble** shots ("Mortgage & Loan Payoff Dashboard", "Loan repayment / Recurring payments") | **[Concept]**. Only titles and tags could be retrieved; not visually inspected. Not evidence of what works | | | | | | | https://dribbble.com/extej/tags/loan , https://dribbble.com/extej/tags/loan-management |

Gaps: Chime is not covered (no lending product of comparable shape). The LendingClub and Upstart in-app layouts are known only from help text (the Upstart sign-in help page returned 403). No real app screenshots of Tala or Branch were viewed.

### 2.2 Patterns that recur across real products

- **One loan card that adapts to state.** The primary CTA changes with autopay status (Upstart). Payoff is a dated *quote* with its assumptions stated (Upstart, SoFi).
- **Payoff is a flow, not a number.** You pick a date, see the amount, then pay now or download a letter (SoFi). For Zenka, the quote is valid for a stated date, because interest accrues.
- **Partial vs full repayment is an explicit choice** (Revolut: reduce the term vs clear the debt). It makes the consequence of overpaying clear.
- **Due-date control is a self-serve relief valve** (LendingClub one-time change, Revolut "Change day", Tala choose-your-date). It is cheaper than hardship and keeps the borrower current.
- **Channel parity.** In-app pull and paybill or merchant code both credit the loan (Tala, Branch). For Zenka this means MTN MoMo and Airtel Money, in app and via USSD or merchant code. The dashboard must show payments from **every** channel.
- **Async payment honesty.** Branch's "wait 15 min, don't pay again" guidance exists because the UI did not show the pending state. Design it in.

### 2.3 Avoiding anxiety-inducing design

- Collections speed, frequency and channels raise distress. The Money and Mental Health Policy Institute recommends standards on escalation speed, contact frequency and accessible channels. HSBC reduced how often it sent debt communications ([3P] https://www.moneyandmentalhealth.org/publications/whos-in-financial-inclusion/, https://uk.irishnews.com/news/uk/charity-praises-bank-for-new-debt-collection-approach-and-improved-customer-help-QQL5LJZYZFJ4NABCAVG257STNM).
- Visibility reduces anxiety (Monzo, above). Do not hide the balance. Pair it with progress ("UGX 1,200,000 of 1,500,000 repaid").
- Monzo's own retrospective found that a home-screen budget bar confused people who did not budget ([Doc] https://monzo.com/blog/2019/10/24/whats-next-for-the-new-look-monzo-app). Keep the home to facts the borrower already understands.
- UMRA and Parliament are focused on aggressive collection and high charges (Monitor link above). Tone and fee transparency are a regulatory concern, not only a UX one.
- **[Rec] Concrete rules for Zenka:**
  - Use red **only** when a payment is actually overdue, and always with an icon and a text label (dataviz skill: status colours are never colour-only).
  - "Due in 3 days" is neutral, not a warning.
  - No countdown timers. No shaming copy. No contact-list or social threats. (Aggressive collection is the explicit concern behind the 2024 guidelines.)
  - Show the total cost of the loan (principal, interest, fees) in UGX before acceptance and on the loan page.
  - "Need help paying?" is always visible on the loan card, not buried in settings.
  - Show the "Regulated by UMRA" disclosure in the footer and on the about page. This is required by the guidelines.

### 2.4 Accessibility

- WCAG 2.2 SC 2.5.8 (AA): targets of at least 24×24 CSS px, or spacing equivalent ([Doc] https://kb.daisy.org/publishing/docs/conformance/wcag/target-size-minimum.html). [Rec] Use 44-48 px for the primary mobile CTAs.
- Charts: dataviz skill rules. Every chart needs a table view. Status uses icon plus label. One axis only. A single series needs no legend.
- [Rec] Format money in UGX with no minor units: `UGX 150,000`. Always show the currency, per our ADR 0002 explicit-currency rule.
- [Rec] Use plain English first, with Luganda and Swahili as later locales. Mifos ships 13 languages including Swahili, which shows that i18n should be structural from day one ([Doc] https://github.com/openMF/web-app).
- [Rec] Low bandwidth: no chart on the borrower home above the fold; use numbers and a progress bar. Charts sit on the loan detail page and are lazy-loaded.

---

## 3. Ops / admin side: what the real systems do

### 3.1 Information architecture

| System | Top-level navigation | Notes | Evidence |
|---|---|---|---|
| **Mambu** | Dashboard · Clients · Groups · Loans · Deposits · Loan Transactions · Deposit Transactions · Activities · Products · Reporting · Accounting · Administration | Menu items hold **custom views** (saved filtered lists). Visibility is by role. Admins manage everyone's views. Activities requires the "Audit Transactions" permission. A tasks badge next to search shows the count of open tasks | [Doc] https://docs.mambu.com/docs/menu-items/ , https://support.mambu.com/navigating-in-mambu |
| **Mambu dashboard widgets** | Latest Activity · Your Tasks · Your Favourite Views · Indicators · Tellers · Your Clients · Upcoming Repayments | Shown according to the user's permissions | [Doc] https://support.mambu.com/navigating-in-mambu |
| **Mifos X / Fineract** | Clients (clients, groups, centres) · Accounting · Reports · Admin (users, organisation, system, products, templates) · sidebar: Checker Inbox & Tasks, Collection Sheet | Angular 20 plus Material SPA. RBAC under Admin. The System section has "Audit Trails". Optional AI copilot that requires human confirmation before writing | [Doc] https://github.com/openMF/web-app ; https://docs.mifos.org/mifosx/user-manual/for-administrators-mifos-x-platform/administration/system |
| **Mifos dashboards** | Executive (`/#/dashboard`): Active Borrowers, Average Loan Size, Women Borrowers %, Youth, Rural. Charts for portfolio by product, monthly disbursement vs repayment flows, onboarding trend, branch map. Filters: branch, product, period. PDF and CSV export. Ops (`/#/system/manage-dashboards`): live KPIs, 10-minute auto-refresh, per-widget role assignment | Widget governance by role is a good pattern | [Doc] https://github.com/openMF/web-app/blob/dev/Dashboard.md |
| **Musoni** | Dashboard (KPIs, pending tasks, recent activity, **personal KPIs per user**) · offline field app · mobile-money integrations · SMS | Strong in East Africa (Kenya case study) | [3P] https://www.getapp.ie/software/2048903/musoni ; https://www.accion.org/wp-content/uploads/2018/09/Microfinance-Bank-Case-Studies-Musoni-Kenya.pdf |
| **HES LoanBox** | Task-management dashboard · application and deal management · decisioning (GiniMachine) · role management by job or branch | Manual, semi-manual or fully automated decisions | [Vendor] https://hesfintech.com/blog/hes-loanbox-lending-platform/ , https://hesfintech.com/credit-decisioning/ |
| **LendFoundry** | Back-office portal: payments, collections, modifications, compliance tracking. Activity dashboard per loan. Role-based access | | [Vendor] https://lendfoundry.com/solutions/loan-servicing-software/ |
| **nCino** | Spreads, credit memo (auto-populated, versioned, collaboratively edited), risk grade worksheet, approval process | Commercial lending; heavier than we need | [Vendor] https://www.ncino.com/solutions/credit-analysis , https://www.finextra.com/pressarticle/69840/ncino-improves-credit-analysis-capabilities |
| **Salesforce FSC** | Lightning record pages with an "Action Plans" component (templated task checklists per record) | Checklists attached to a record are a useful pattern for KYC and onboarding | [Doc] https://trailhead.salesforce.com/content/learn/modules/action-plans-in-financial-services-cloud/set-up-action-plans-for-lightning-experience |
| **Pipefy** loan template | Kanban phases: intake → risk analysis → decision → issuing, plus a record of denied applications. "My work" groups cards into Near due / Overdue / Late / Expired / Done | Clear SLA vocabulary | [Doc/Vendor] https://www.pipefy.com/templates/loan-applications , https://help.pipefy.com/articles/1602018-my-tasks |

Lendflow and Finastra: searches returned nothing usable, so they are excluded rather than guessed at.

### 3.2 Application review queue

Observed:
- **Maker-checker inbox with bulk actions.** Mifos lists pending items and lets the checker select several with checkboxes and Approve, or Disburse in bulk ([Doc] Mifos checker inbox, link above). Mambu allows a loan to be fully edited only while it is pending approval ([Doc] https://support.mambu.com/navigating-in-mambu).
- **Self-assignment before review.** In Turnkey Lender, the underwriter assigns the application to themselves, and only then do the details open ([Vendor], link above).
- **SLA states** (Pipefy): due-date proximity shows yellow, then red once passed. A per-phase lead-time breach shows "Late". A whole-pipeline breach shows "Expired".
- **Saved views** (Mambu custom views; Basis design system "Saved views": sort, columns, filters, and a "Save changes to view" button that lights up when the view is modified) ([Doc] https://design.basis.com/patterns/saved-views).
- **Bulk-action bar** after selection. Destructive bulk actions are confirmed with the row count. Show only the actions valid for *all* selected rows. Selection persists across pages ([3P] https://www.saasui.design/blog/saas-data-table-ui-patterns). Use pagination for audit and reference work, and virtualised scroll for monitoring.

[Rec] Zenka queue design:
- **Columns:** application ID · applicant (masked phone, name) · product@version · amount UGX · term · submitted (relative time) · **SLA chip** · assignee · status · risk band.
- **Default saved views:** "Unassigned", "Mine", "Breaching SLA", "Awaiting checker", "Decided today".
- **Filters** sit in one row above the table (dataviz skill: filters in one row): status, product, amount range, date, assignee.
- **SLA chip states:** On track (neutral) → Due soon (warning, clock icon) → Breached (critical, alert icon, with a text label). The colour is never the only signal.
- **Density:** a comfortable/compact toggle. The ID and amount columns are frozen. Amounts are right-aligned in tabular numerals.
- **Bulk:** assign and reassign only in the MVP. Do **not** offer bulk approve for credit decisions; ADR 0005 says decisions are human-recorded and per application. Bulk approve suits checker steps like product publishing and disbursement batches later.

### 3.3 Underwriting / decision screen

Observed (Turnkey Lender, [Vendor]):
- One screen.
- An aggregate score at the top.
- A system decision with good/bad odds and probability of default.
- "Matched decision rules".
- Tabs: Customer Rating, Details, Contacts, Documents (auto-attached agreement), Credit History.
- Actions at the top: Reject, Reprocess, Approve.

nCino adds a versioned credit memo ([Vendor]).

Reason codes: provide a specific list, choose the real principal reasons, and use "Other" with an explanation. Practice is about four reasons ([Doc] CFPB Circular 2023-03, link above; [3P] https://www.consumerfinancemonitor.com/2023/09/20/cfpb-revisits-adverse-action-notice-requirements-when-using-artificial-intelligence-or-complex-credit-models).

[Rec] Zenka layout (desktop, three zones):

```
┌ Header: App #, applicant, product@v, amount UGX, term, status, SLA chip, assignee [Assign to me] ┐
├ Left 2/3: tabs ──────────────────────────────────────┬ Right 1/3: sticky Decision panel ──────────┤
│ Summary | KYC | Affordability | Bureau | Mobile-money │ Policy checks (pass/fail list, icon+label) │
│ history | Documents | Prior loans | Activity (audit)  │ Outcome: ○ Approve ○ Reject (○ Refer)      │
│                                                       │ Reason codes (multi-select, ≤4) + note    │
│ Summary = KYC status chips (NIN verified, phone↔NIN   │ Approve: amount/term may be ≤ requested   │
│ match, sanctions), affordability (income, obligations,│ [Record decision] → confirm dialog        │
│ instalment/income %), bureau score + band             │ Second approver shown if maker-checker    │
└───────────────────────────────────────────────────────┴────────────────────────────────────────────┘
```

- KYC in Uganda means the NIRA National ID (NIN) plus the SIM registered to that NIN. Show each check as its own status row, not a single "KYC OK". [Rec]
- Affordability: show the proposed instalment as a share of verified income on a **meter** against the policy limit (dataviz: a single ratio against a limit is a meter, not a pie).
- Mobile-money history: an inflow and outflow column chart by month. Bars, one axis, with a table toggle.
- The Activity tab is the per-application audit trail (section 3.6).

### 3.4 Portfolio KPIs: definitions and chart choices

Chart forms follow the dataviz skill's "job → form" table: a single headline is a stat tile, change over time is a line, part-to-whole is a stacked bar, and a ratio against a limit is a meter.

| KPI | Definition (use exactly; label it in the UI tooltip) | Display / chart | Source of definition |
|---|---|---|---|
| **PAR1 / PAR30 / PAR90** | Σ outstanding principal of loans with any instalment > N days past due ÷ Σ gross outstanding principal. Balance-weighted. Principal-overdue only (CGAP standard; loans with only interest overdue are excluded) | Stat tiles (value + delta vs last month + sparkline). Trend: **one line per bucket on one axis**, with at most 3 lines, direct-labelled. Drill down by product, vintage and officer | https://www.brytsoftware.com/what-portfolio-at-risk-measures/ ; https://docs.brainysoft.ru/en/instructions/operational-activities/reports/analytical-financial-indicators.html ; https://www.cgap.org/blog/microfinance-and-covid-19-is-insolvency-on-horizon |
| **Aging buckets** | Outstanding principal in Current / 1-30 / 31-60 / 61-90 / 90+ DPD | **Stacked horizontal bar** (part-to-whole, ordered). Use an ordinal ramp from neutral to critical, not categorical hues | buckets per https://www.erpresearch.com/industries/financial-services/microfinance |
| **NPL ratio** | [Rec] Outstanding principal of loans > 90 DPD (or written off in the period) ÷ gross outstanding. Align the threshold with the UMRA/BoU definition before launch (not verified here) | Stat tile | [Rec] |
| **Disbursed** | Σ principal disbursed in the period (UGX) and count | Stat tile, plus a monthly column chart | Mifos executive dashboard shows disbursement flows (Dashboard.md) |
| **Collections rate** | [Rec] Σ amount collected against instalments due in the period ÷ Σ amount due in the period. Report "on-time" (by the due date) separately from "by period end" | Line over time, one axis. Never dual-axis with UGX collected; show UGX as a separate chart | [Rec] |
| **Cohort repayment / collection curve** | For loans disbursed in month M: cumulative collected ÷ original principal, by months on book | **Multi-line, one line per vintage** (at most 6, or highlight the latest and grey the rest = the "emphasis" form). Alternative: a vintage × MOB **heatmap** with a sequential single hue | https://knowledgebase.cascadedebt.com/cohort ; https://www.experian.com/blogs/insights/using-maturation-curves-in-early-lifecyle-treatment-strategy-part-1/ |
| **Cumulative default rate (CDR) by vintage** | Defaulted balance to MOB n ÷ original vintage balance | Same as above | https://legalclarity.org/what-is-vintage-risk-and-how-is-it-measured/ |
| **Approval rate** | Approved ÷ decided (exclude withdrawn and pending) in the period, by product version | Stat tile, plus a weekly line | [Rec] |
| **Time to decision** | submitted_at → decided_at. Show the **median and p90**, not the mean | Stat tile (median) plus a distribution (histogram) | [Rec] |
| **SLA breach count** | Open applications past the SLA threshold, right now | Stat tile with a critical icon when > 0. Links to the "Breaching SLA" view | Pipefy SLA states |
| **Queue depth** | Open applications by status | Small stacked bar or simple counts | [Rec] |
| **Payments pending confirmation** | Mobile-money requests not settled after X minutes | Stat tile. Links to reconciliation | [Rec], driven by MoMo async behaviour |

Dashboard layout [Rec]:
- One KPI row of at most 6 stat tiles: Outstanding portfolio, PAR30, Disbursed (MTD), Collections rate (MTD), Open apps / SLA breaches, Pending payments.
- Two charts below: the PAR trend and the vintage curves.
- Global filters in one row: period, product, branch or channel.
- No donuts, except a part-to-whole at a glance with 6 or fewer segments.
- No dual axes.
- Use the inclusion KPIs the Mifos executive view has (women %, youth, rural) only if Zenka collects those attributes.

### 3.5 Reconciliation views

Evidence: Mambu exposes a separate "Loan Transactions" view and an "Include Collections Item" option ([Doc] menu-items link). Mifos has a Collection Sheet in the sidebar. Branch support asks for the M-Pesa transaction code to trace missing payments (3P link above).

[Rec] Zenka reconciliation screen:
- Three tabs: **Matched**, **Unmatched provider transactions** (money received, no loan found), and **Unconfirmed internal requests** (we asked, the provider has not confirmed).
- Columns: provider (MTN or Airtel) · provider txn ID · our reference · MSISDN (masked) · amount UGX · provider timestamp · status · matched loan.
- Actions: a manual match, which is maker-checker and must be audited, and "re-query provider status".
- Daily settlement totals: provider statement total vs ledger total, with the variance highlighted.
- ADR 0004 (payment verification before activation) already implies this domain.

### 3.6 Audit history

- Mambu: the audit trail covers UI **and** API actions per tenant. It is searchable and filterable by API, an early-access add-on. A separate "Activities" menu needs the Audit Transactions permission ([Doc] https://docs.mambu.com/docs/audit-trail/ ; menu-items link).
- Mifos/Fineract: "Audit Trails" under Admin → System. Fineract has a `fineract-command-audit` module, which shows command-level auditing ([Doc] https://apache.googlesource.com/fineract/+/develop/fineract-command-audit/src/main/java).
- [Rec] Two surfaces:
  1. A per-entity **Activity timeline** on the application, loan and product pages. Each entry shows who, role, what, when (absolute plus relative), and the before→after diff for changed fields. Maker and checker appear as a pair.
  2. A global **Audit log** with filters (actor, entity type, action, date) and CSV export, restricted to compliance and admin roles.
- Our outbox events (ADR 0003) are the natural source.

### 3.7 Role-based access

Evidence: Mambu menu visibility is by role, and widgets and views are permission-gated. Mifos assigns roles per widget. HES grants roles by job or branch (links above).

[Rec] Initial roles:

| Role | Can |
|---|---|
| Loan officer | Review and decide within a limit |
| Senior credit / checker | Decide above the limit, approve product versions |
| Product manager | Draft product versions (maker) |
| Finance / recon | Reconciliation and manual match maker |
| Collections agent | Delinquent loans, contact log |
| Compliance / auditor | Read-only everywhere plus the audit log |
| Admin | Users and roles |

- Hide the navigation a role cannot use; do not just disable it.
- Show the user's role and approval limit in the user menu.
- Mask PII by default (the Mifos client list can mask names for compliance: https://github.com/openMF/web-app).

### 3.8 Dark vs light for ops tools

- A 2025 eye-tracking study on dashboards found dark mode improved accuracy and confidence on medium-complexity tasks, with lower perceived workload ([Doc/peer-reviewed] https://alexandria.unisg.ch/handle/20.500.14171/122292).
- Practitioners still recommend light as the default, with a toggle ([3P] https://interworks.com/?p=65721).
- The evidence is mixed ([3P] https://www.vivantio.com/blog/dark-mode-vs-light-mode-for-saas/).
- [Rec] Ship light by default with a user toggle. Build tokens for both from day one. The dataviz skill requires dark mode to be *selected* (its own steps, validated against the dark surface), not an automatic inversion.

---

## 4. Recommended IA and key screens

### 4.1 Borrower (web + mobile bottom tabs)

Mobile bottom tabs (4): **Home · Loans · Pay · Help**. Profile sits behind the avatar in the header.
Web: the same four destinations as a left rail or top navigation.

| Screen | Contents (above the fold first) | Notes |
|---|---|---|
| **Home** | (1) Next payment card: **amount UGX, due date (absolute + "in 5 days"), status chip, [Pay now]**. (2) Progress bar: repaid vs total, with "UGX X left". (3) Pending-payment banner if a MoMo request is unconfirmed. (4) Application status card if one is in flight. (5) "Need help paying?" link | No chart above the fold. If there is no loan, show the application CTA and product eligibility |
| **Apply** (from Home or Loans) | Product (published version) → amount and term with a **live total-cost breakdown** → confirm | Uses existing submit |
| **Application status** | A stepper: Submitted → In review → Decision → Disbursed. On rejection: plain-language reasons (from reason codes) and what to do next | |
| **Loan detail** | Balance breakdown (principal, interest, fees), schedule table (date, amount, status: paid / due / overdue with icon + label), a principal-vs-interest stacked column chart (lazy, with a table toggle), transactions | Schedule = a table first (dataviz: a table view is required) |
| **Pay** | Choose: next instalment / custom amount / **pay off today (dated quote)** → choose MTN or Airtel and the number → "Approve on your phone" → pending → success with a receipt | Idempotency key per attempt. Block a duplicate while pending |
| **Payoff quote** | Quote amount valid until a date, with assumptions spelled out (Upstart pattern), [Pay now] / [Download letter] | |
| **Documents** | Loan agreement, key facts, receipts, statements (PDF) | |
| **Notifications / settings** | SMS + in-app reminders (T-3, T-0, T+1), autopay or standing MoMo debit when providers support it, language | Respect frequency limits (MMHPI) |
| **Help** | FAQ, contact (call, WhatsApp, in-app), **change due date**, **request hardship plan**, complaint, "Regulated by UMRA" | |

### 4.2 Admin console

Left navigation:
- **Home**: role-specific; officers land on their queue, management on the portfolio view.
- **Applications**: queue, then detail and decision.
- **Loans**: servicing list with saved views, then loan detail.
- **Collections**: the delinquent book by DPD bucket, a contact log, promises to pay.
- **Payments**: reconciliation.
- **Portfolio**: KPIs and vintages.
- **Products**: versions, drafts, awaiting checker.
- **Customers**.
- **Audit log**.
- **Admin**: users, roles, limits, reason codes.

Top bar: global search (application or loan ID, phone, NIN), a task count badge (Mambu pattern), and the user and role.

---

## 5. Backend gaps

We have today:
- `POST /v1/loan-applications`
- `GET /v1/loan-applications/{id}`
- `POST /v1/loan-applications/{id}/decision` with `{outcome, reason}` free text (`backend/src/lending/origination/presentation/http.py`).

Loan products has an application service (draft, revise, publish with maker-checker) but **no HTTP router** is mounted in `backend/src/lending/main.py`.

| Needed for | Endpoint / capability (new) | Priority |
|---|---|---|
| Admin queue | `GET /v1/loan-applications?status=&product=&assignee=&submitted_from=&cursor=` (keyset pagination, sort), plus SLA fields (`submitted_at`, `sla_due_at`) | MVP |
| Assignment | `POST /v1/loan-applications/{id}/assignment` | MVP |
| Reason codes | Reason-code catalogue (`GET /v1/reason-codes`); decision body becomes `{outcome, reason_codes[], note}` | MVP |
| Borrower "my applications" | `GET /v1/me/loan-applications` | MVP |
| Products UI | HTTP for the existing service: `GET /v1/loan-products`, `GET .../{id}/versions`, `POST` draft, `PATCH` revise, `POST .../publish`; plus a borrower-facing "published products" list | MVP |
| Audit timeline | `GET /v1/{entity}/{id}/activity` from outbox events; global `GET /v1/audit-events` | MVP (per-entity), Phase 2 (global) |
| AuthN/Z | Roles, approval limits, the current-user endpoint (`GET /v1/me`) | MVP |
| Loan servicing | Loan account aggregate (created on disbursement), `GET /v1/me/loans`, `GET /v1/loans/{id}`, schedule, transactions | Phase 2 |
| Payments | `POST /v1/loans/{id}/payments` (MoMo request-to-pay, idempotent), provider callback webhook, `GET` payment status | Phase 2 |
| Payoff | `GET /v1/loans/{id}/payoff-quote?as_of=` | Phase 2 |
| Disbursement | Disburse an approved application to mobile money (maker-checker) | Phase 2 |
| Reconciliation | Provider transaction ingest, match and unmatched lists, manual match | Phase 3 |
| Portfolio KPIs | Read-model / reporting endpoints (PAR buckets, vintages, collections rate, approval rate, time to decision) | Phase 3 (approval rate and time-to-decision can be Phase 1 from origination data) |
| Documents | Agreement and receipt PDF generation and listing | Phase 2-3 |
| Notifications | SMS reminders, notification preferences | Phase 3 |
| Hardship / due-date change | Request and approve workflow | Phase 3 |

---

## 6. MVP order (recommended)

1. **Admin: application queue + decision screen** (list, filter, assign, SLA chip, decision with reason codes, per-application activity timeline). It unblocks the business process we already model. Needs: list, assignment, reason codes, activity, roles.
2. **Admin: products screens** (versions table, draft and revise form, "awaiting checker" view, publish with the checker identity shown). The backend logic already exists; only HTTP is missing.
3. **Borrower: apply + application status** (product picker from published versions, total-cost preview, status stepper, plain-language rejection reasons). Needs: `GET /me/loan-applications` and the published-products list.
4. **Admin home v0**: open apps, SLA breaches, approval rate, median and p90 time to decision. Everything here is computable from origination data alone.
5. **Borrower home + loan detail + pay flow** (next-payment card, progress, schedule table, MoMo pay with a pending state, payoff quote). Requires the loan servicing and payments modules.
6. **Admin: loans, collections (DPD buckets), reconciliation**.
7. **Portfolio analytics**: PAR trend, aging stacked bar, vintage curves and heatmap, collections rate.
8. **Help, hardship, due-date change, notifications preferences, documents**.

---

## 7. Open questions

- What is the regulatory NPL and write-off definition for UMRA Tier 4? It was not verified here.
- Do MTN and Airtel Uganda offer a recurring debit or mandate for "autopay"? It was not verified. Until then, use reminder-driven, borrower-initiated payments.
- Is the USSD channel in scope? With roughly 62% feature-phone subscriptions, a USSD or SMS repay path may matter more than the mobile web home.
- Hands-on validation is needed: install `agent-browser`, then review the Mifos demo (https://demo.mifos.community, credentials on the login page) and real Tala and Branch screenshots before building high-fidelity designs.
