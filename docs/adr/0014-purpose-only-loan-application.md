# ADR 0014: The loan application asks only why the borrower wants the loan

- Status: Proposed
- Date: 2026-11-12

## Context

The mobile app asked five questions on every loan application: main income source, monthly
income, other loans owed, what the borrower can repay each week and the purpose (typed). The
borrower had already answered a longer questionnaire after the ID check. The product owner
wants the shorter flow common to Ugandan mobile lenders: amount, a purpose picked from a list,
the repayment plan, a pre-agreement statement and a confirmation.

No eligibility, limit or pricing rule reads the income answers (ADR 0008 decision 5). Staff
read them when deciding.

## Decision

1. `applicant.purpose` stays required. `income_source`, `monthly_income`, `existing_loans` and
   `weekly_affordable_repayment` become optional in `POST /v1/loan-applications`.
2. A missing answer is stored and returned as `null`, meaning "not asked". The backend never
   invents a value for it, so staff can tell a declared zero from a question that was not asked.
3. The app sends only the purpose label the borrower picked (Personal, Business, School fees,
   Medical, Buy goods, Emergency). Other clients may still send the income answers, and they
   are validated exactly as before.
4. The admin console shows "Not asked" for missing answers.

## Consequences

- Stored applications keep their answers. New ones from the app carry only the purpose, so
  staff rely on the onboarding profile, the credit questionnaire and the credit check.
- Using income or affordability in an automated decision later needs those answers again,
  from a source the lending policy approves. That is a lending policy change for a human to
  approve.
- Applicant JSON in `origination.loan_applications.applicant` may hold `null` for these four
  fields. No migration is needed.
