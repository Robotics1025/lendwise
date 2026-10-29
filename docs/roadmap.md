# LendWise roadmap

Last updated: 29 October 2026.

LendWise is a digital lending system for a Ugandan money lender. Borrowers apply on the web and receive the loan on MTN MoMo or Airtel Money. Staff run applications, identity checks and loan products from an admin console. This roadmap shows what exists today, what comes next and what the client must decide before each phase can finish.

The phases are in order of dependency: each one needs the one before it. Sizes are rough (S = days, M = 1–2 weeks, L = 3+ weeks) and assume the client's answers arrive on time.

## Where we are

| Phase | What it delivers | Status |
|---|---|---|
| 1. Apply and decide | Website, borrower sign-up, ID checks, applications, staff decisions, products, limits | **Done** |
| 2. Hosting (pilot) | A shareable link on free hosting for demos and a pilot | **In progress** |
| 3. Money out and in | Disbursement to mobile money, repayments, balances | Next |
| 4. Collections and messages | Reminders, overdue handling, late fees | Planned |
| 5. Security and compliance | Hardening needed before real borrowers | Planned (can start alongside 3) |
| 6. Reporting and operations | Portfolio reports, customers, audit log, settings | Planned |
| 7. Mobile app | Flutter app for Android | Planned |
| 8. Production launch | Paid hosting, own domain, monitoring, automated ID checks | Planned |

## Phase 1: Apply and decide (done)

**Website** (marketing): loan products, costs, how it works, FAQ, light and dark mode.

**Borrower portal**
- Sign up with email (confirmation email) or Google; log in and log out.
- Onboarding: name, mobile money number, consents.
- Identity verification: National ID number, card number, date of birth, photos of the ID and an optional selfie.
- Dashboard: application status, borrowing limit and how to raise it, mobile money line with the network logo, quick actions, search.
- Apply: a three-step form in an overlay, with a live cost quote from the server, a choice of Quick loan (days) or Personal loan (months), and the amount capped at the borrower's limit.

**Admin console** (staff only)
- Staff sign-in with invites; roles; admins manage staff.
- Applications queue with service-level timers, assignment and decisions with reason codes.
- ID checks: photos beside the details, a checklist, verify or reject.
- Loan products with two-person approval and the 2.8% monthly interest cap.
- Borrowing limits: level ladder with two-person approval, per-borrower limit history and manual adjustment.

**Backend**: accounts and sessions, identity verification with encrypted ID photos, applications and offers, loan products, borrowing limits, audit records. All data in PostgreSQL. About 1,400 automated backend tests and about 430 web tests.

## Phase 2: Hosting for a pilot (in progress, S)

Goal: a link the client can open from anywhere.

- [x] Database on Supabase (Frankfurt), tables created, placeholder products loaded.
- [x] Code in a private GitHub repository.
- [x] Backend packaged as a container; web apps ready for hosting; setup file for Render.
- [ ] Gmail App Password for sending confirmation emails.
- [ ] Render account and API key; create the four services and set their secrets.
- [ ] Add the public addresses to Firebase for Google sign-in.
- [ ] Create the first admin on the hosted system; full test from sign-up to decision.

Free hosting sleeps after 15 minutes idle (about a minute to wake). Good for demos and a small pilot, not for launch.

## Phase 3: Money out and in (next, L)

Goal: an approved borrower receives money and repays it.

- Offer acceptance on the borrower side (the offer screen exists; wire it to disbursement).
- Mobile money integration for **disbursement** (send to MTN or Airtel) and **collection** (borrower pays in), through MTN MoMo and Airtel Money APIs or an aggregator. Payment verification before a loan becomes active (ADR 0004).
- Loan accounts: schedule, balance, payments applied, early repayment, loan closed.
- A ledger so every shilling is accounted for; daily reconciliation against the mobile money statements.
- Closing a loan feeds the borrowing-limit ladder (repaid on time moves the borrower up a level).
- Borrower pages "My loans" and "Repayments" filled in; admin "Loans" and "Payments" pages.

**Client must decide:** mobile money provider or aggregator and its contracts; disbursement and collection fees; who pays them; early repayment terms.

## Phase 4: Collections and messages (planned, M)

- SMS and email reminders before and on the due date (SMS provider needed).
- Overdue tracking; marking a loan defaulted after the agreed number of days; borrowing frozen until repaid.
- Late fees, with total charges on a defaulted loan capped at 50% of the amount lent (UMRA digital lending guidelines).
- Collections queue in the admin console with contact notes.
- Respectful contact rules: no contacting family or friends, no shaming.

**Client must decide:** late fees, reminder timing, when a loan counts as defaulted, SMS provider.

## Phase 5: Security and compliance (planned, M; can run alongside Phase 3)

- "Forgot password" for borrowers; limits on failed sign-in attempts.
- Two-step sign-in for staff.
- NIN and card number encrypted in the database; one account per NIN.
- Data retention and deletion rules for ID photos; data protection registration (PDPO).
- Credit reference bureau checks and reporting, if required by the licence.
- Independent security test before launch; regular backups and a restore drill.

**Client must decide:** retention periods, credit bureau, whether data may be stored outside Uganda.

## Phase 6: Reporting and operations (planned, M)

- Portfolio dashboard: loans outstanding, repayments, overdue, defaults.
- Reports with export to spreadsheet.
- Customers page (one view of a borrower across applications and loans).
- Audit log page for auditors.
- Settings page (company details, reason codes, notices).

## Phase 7: Mobile app (planned, L)

- Flutter app for Android (most borrowers), then iOS.
- Same backend and design colours (already exported for Flutter).
- Camera capture for ID photos, push notifications for reminders.
- Google Play listing, including Play's personal-loan app rules for Uganda.

## Phase 8: Production launch (planned, M)

- Own domain (for example lendwise.ug) and professional email.
- Move the web apps to Cloudflare (Workers Paid plan, Next.js 16 upgrade); backend on paid hosting with no sleep.
- Automated ID checks through Smile ID or NIRA, replacing manual review for most borrowers.
- Monitoring, alerts and error tracking; automatic deployment from GitHub.
- Final legal content (licence number, company name, terms, privacy notice) replacing every placeholder.
- Real products, rates and limit levels approved by the client, replacing the placeholders.

## Decisions waiting on the client

Full list with background in [client-questions.md](client-questions.md). The ones that block the most work:

1. Company name, UMRA licence number, final brand (do not use "Zenka": an existing Ugandan lender uses it).
2. Products: amounts, terms (days or months), interest and fees; whether fees count towards the 2.8% cap.
3. Borrowing limit levels and what happens after late payment or default.
4. Mobile money provider or aggregator (blocks Phase 3).
5. ID verification provider and whether a selfie is required.
6. Where data may be stored and who owns the cloud accounts.
