# Staff console redesign on shadcn/ui

Status: approved by the product owner on 2026-11-12. Supersedes the console's current screens.

## Goal

A professional, simple staff console that someone new can use without training. Every screen is
rebuilt from shadcn/ui components (MIT, copied into the repo). Only the LendWise colours are
kept: navy `#07213C` / `#1A2E44`, mint `#22D172`, light and dark themes.

## Kept as is

- Next.js 16 + OpenNext (ADR 0019), Tailwind v4.
- Server-side backend calls through the `/api/*` proxies, session cookie, role checks, the
  `lib/` request and type helpers, and the tests for that logic.

## Rebuilt from scratch

1. **Sign-in, set password:** shadcn `login-03`-style split screen (form + navy brand panel).
2. **Shell:** shadcn `sidebar` (collapsible to icons, account menu in the footer) and a header
   with breadcrumbs, search and theme switch.
3. **Home:** "Needs you now" (loans to approve, IDs to check, chats to answer, money not sent)
   and four money figures in plain words (lent out, paid back, still owed, late). No charts.
   Cards appear only for the roles that can act on them.
4. **Navigation (six items):** Home; Requests (Applications, ID checks); Loans (All loans,
   Payments, Late payers); Customers; Chats; Settings (Products, Borrowing limits, Staff, Audit
   log, Reports). Old URLs redirect to the new ones.
5. **One pattern per kind of screen:** lists use one shadcn data table (search, filters, status
   badges, paging, empty/loading/error states); detail pages use header + tabs + cards; actions
   use one confirm dialog; forms use shadcn form fields with inline errors; toasts for results.
6. **Plain language:** "Late payers" not "Collections", "Money not sent" not "Payout failed",
   "Waiting too long" not "SLA breached", "Reports" not "Portfolio".

## Delivery

1. Foundation (one agent): shadcn setup and theme tokens, sign-in, shell, Home, shared
   components (data table, page header, stat card, status badge, confirm dialog, empty states).
2. Pages (two agents in parallel, on the foundation): Requests + Customers + Chats; Loans +
   Settings.
3. Review in a browser (light/dark, desktop and phone width), axe checks, then deploy on approval.
