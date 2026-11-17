# Questions for the business owner

The lending system is being built with safe placeholder settings so work can continue. Before it
can take real customers or move real money, the business needs to answer these. Each answer
becomes a setting in the system; no rebuild is needed.

## 1. Company and licence (required before launch)

1. Registered company name and trading name. Is "LendWise" the final brand? (Do not use "Zenka": an existing lender, Zenka, already operates in Uganda. The internal working name has been renamed to LendWise.)
2. Which licence does the business hold or plan to hold: UMRA money lender, non-deposit-taking
   microfinance institution, or partnership with a bank?
3. Licence number, company registration number, and Personal Data Protection Office (PDPO)
   registration number. The law requires these to be shown on the website and app.
4. Physical office address and customer contact channels (phone, WhatsApp, email).

## 2. Loans and pricing

5. Which loan products will launch: personal loans, business loans, or both? Any revolving
   "line of credit"?
6. For each product: minimum and maximum amount, shortest and longest term.
7. Interest rate per month, and whether it is charged on a reducing balance or flat.
   *Note:* money lenders are capped at 2.8% per month (Legal Notice, November 2024; under court
   challenge, so treat as binding).
8. Any fees? *Note:* the Money Lenders Act (s.96) may prohibit charging borrowers for the cost of
   arranging a loan, so a lawyer should check any "processing fee".
9. Late-payment penalty. *Note:* UMRA caps it at half of the original interest; no compounding.
10. Repayment schedule: monthly instalments? When is the first payment due after the money is sent?

## 3. Decisions and operations

11. Who approves loans, and are there approval limits by amount?
12. What are the standard reasons for rejecting an application, and how should each be
    explained to the customer?
13. How quickly should an application be decided (for example, within 24 working hours)?
14. Will borrowers be checked with a credit reference bureau? Which one?
15. Will national ID (NIN) be verified with NIRA through a vendor? Which vendor?

## 4. Money movement

16. Flutterwave account status for Uganda collections and payouts (MTN MoMo and Airtel Money).
17. MTN MoMoPay merchant code and Airtel merchant ID for customers who pay by USSD.

## 5. Customers and content

18. Languages at launch: English only, or English and Luganda?
19. Photos or illustrations for the website (must be licensed or owned).
20. Complaints process: who handles complaints and how quickly (UMRA expects 30 days or less).

## Already decided for the business (tell us if you disagree)

- No customer testimonials, customer counts or awards on the website unless they are real and
  can be proven.
- The app will never read customers' contacts, SMS or call logs, or message their family or
  friends. UMRA guidelines forbid this, and a Ugandan lender was criminally convicted in 2025
  for misusing borrower data.
- Every loan shows the total amount to repay before the customer accepts.

## Identity verification (added 2026-10-24, ADR 0006)

1. Which provider should verify National IDs automatically: Smile ID, NIRA directly, or another? Until a contract is signed, loan officers check ID photos by hand.
2. Is a selfie required, or optional?
3. Besides the National ID, do you accept a passport or driving permit?
4. What is the minimum and maximum borrower age? (The system currently uses 18–75.)
5. How long must ID photos be kept after an account closes, and when must they be deleted?
6. Please approve the identity rejection reasons: unreadable photo, details don't match the ID, name doesn't match, selfie doesn't match, ID expired or invalid.

## Borrowing limits and short loans (added 2026-10-28, ADR 0007)

1. Starting limit for a new borrower, and the limit levels after each on-time repayment. (Placeholder: 100,000 → 200,000 → 400,000 → 700,000 → 1,000,000 → 2,000,000.)
2. Loan terms to offer. Decided 2026-11-15 (ADR 0026): every term gives at least 61 days to repay in full (Google Play Personal Loan policy), so at least 61 days or 3 months. Still open: which terms within that, and whether a quick loan should be repaid in weekly instalments.
3. Interest and fees per product. The legal cap for money lenders is 2.8% per month; do fees count towards it? Please confirm with your compliance adviser.
4. What happens when a borrower repays late or defaults: keep the level, drop to the start level, or block new loans? After how many days overdue is a loan "defaulted"?
5. Late fees: how much, and when? UMRA rules cap total charges on a defaulted loan at 50% of the amount lent.
6. Is a first loan discounted or interest-free (some lenders do this to attract new borrowers)?

## Hosting and data location (added 2026-10-28)

1. The database is hosted on Supabase in Frankfurt (EU), because no provider offers an East Africa region. Under the Data Protection and Privacy Act 2019, is storing borrower data (including ID photos) outside Uganda acceptable, and is borrower consent or a PDPO registration needed for it?
2. Who should own the production cloud accounts (Supabase, Cloudflare, Firebase): the client's company or the developer?
