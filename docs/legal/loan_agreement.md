> **DRAFT — for review by Ugandan counsel and the company before publication.**
> Not legal advice. Do not use with borrowers until approved. Version: `loan-agreement-2026-11-draft`.
>
> **Template notes (remove before rendering).** `{{...}}` fields are filled from the offer the
> borrower is shown (`OfferView` / `QuoteView` in the API; field names match). `[TBC: ...]` are
> company facts still to be confirmed. Sections marked *conditional* are shown only when the
> condition holds. Never render this agreement with any value missing.

# LendWise Loan Agreement

Agreement number: `{{application_id}}`
Date of offer: `{{offer.issued_at}}` — this offer expires at `{{offer.expires_at}}`.

## 1. The parties

- **Lender:** Goodison Park Company Limited, trading as LendWise, company registration number [TBC: company registration number], licensed by the Uganda Microfinance Regulatory Authority (UMRA) as a money lender, licence number [TBC: UMRA licence number], of New Portbell Road, UICT – Nakawa Campus, P.O. Box 101366, Kampala, Uganda.
- **Borrower:** `{{borrower.full_name}}`, NIN `{{borrower.nin}}`, mobile money number `{{borrower.mobile_money_number}}`.

## 2. Key facts

| | |
|---|---|
| Loan amount (principal) | `{{quote.currency}} {{quote.principal}}` |
| Fees deducted before payout (itemised below) | `{{quote.currency}} {{fees_total}}` |
| **Amount you will receive** on mobile money | `{{quote.currency}} {{quote.amount_received}}` |
| Interest rate | `{{quote.monthly_interest_rate}}`% per month, which is `{{quote.annual_interest_rate}}`% per year |
| How interest is worked out | `{{quote.interest_basis}}` (for example "flat" or "reducing balance"); the rate is fixed for this loan |
| Total interest | `{{quote.currency}} {{quote.total_interest}}` |
| **Total cost of credit** (interest + all fees) | `{{quote.currency}} {{quote.total_cost_of_credit}}` |
| **Total amount you will repay** | `{{quote.currency}} {{quote.total_repayable}}` |
| Term | `{{quote.term}} {{quote.term_unit}}` |
| First payment due | `{{quote.first_due_date}}` |

### Fees

| Fee | Amount | When it is charged |
|---|---|---|
| `{{fee.name}}` (one row per fee) | `{{quote.currency}} {{fee.amount}}` | Deducted from the loan at payout |

There are **no other fees or charges** for this loan.

### Repayment schedule

| # | Due date | Principal | Interest | Amount due |
|---|---|---|---|---|
| `{{instalment.number}}` (one row per instalment) | `{{instalment.due_date}}` | `{{instalment.principal}}` | `{{instalment.interest}}` | `{{instalment.amount}}` |

## 3. The loan

1. We lend you the principal above. We pay the **amount you will receive** to your mobile money number `{{borrower.mobile_money_number}}`, which is registered in your name.
2. The loan starts only when the mobile money payment to you has been confirmed. If it fails, you owe nothing.
3. You agree to repay the instalments on the due dates in the schedule.

## 4. Paying

- You can pay through the app (approve the payment request on your phone) or by the other ways shown in the app. [TBC: list approved merchant codes or pay bills.]
- We send you a receipt for every payment by SMS or in the app.
- Payments go first to interest that is due, then to principal. [TBC: confirm allocation order with the company.]

## 5. Paying early

You may repay part or all of the loan **at any time, with no early repayment fee**. [TBC: state how interest is reduced when you repay early, per approved policy.]

## 6. Paying late

- *Conditional: shown only if the approved product policy sets a late charge.* If an instalment is not paid on its due date, we charge `{{late_charge_description}}` on the **overdue amount only**. It is simple interest, never compounded. Your loan interest rate does not go up because you are late.
- *Otherwise shown:* **We do not charge any late fee or penalty interest on this loan.**
- The total we can recover is limited by law. [TBC: counsel to confirm the wording of the UMRA cap on default interest and total recovery.]

## 7. Default

Your loan is in default if an instalment is unpaid for `{{default_after_days}}` days after its due date [TBC: confirm from approved policy]. If that happens:

- we will contact you to agree a way to pay, such as a payment plan;
- we may report the default to credit reference bureaus, after telling you first;
- we may stop giving you new loans until it is repaid;
- we may, as a last step, take legal action to recover the amount owed. Any recovery costs must be reasonable and will be itemised for you.

## 8. How we collect (your protections)

We follow our Collections Policy. In particular:

- we will **never** threaten you, use abusive language, or shame you in public or on social media;
- we will **never** contact your family, friends, employer or anyone in your phone about your debt. We contact a reference you chose **only** to ask how to reach you if we cannot reach you ourselves, and we will not tell them about your loan;
- we contact you only between **8am and 7pm**, and not on public holidays [TBC: confirm];
- if we use a recovery agent, we tell you their name and contact details by SMS or email **before** they contact you. Approved agents: [TBC: list of approved recovery agents, or "none"].

## 9. Cooling-off period (*conditional*)

*Shown only if the loan is UGX 3,000,000 or more and for 1 year or longer [TBC: counsel to confirm thresholds].* You may cancel this agreement within **3 working days** of accepting it by repaying the amount you received. [TBC: any cancellation charge allowed by law, at most 5%.]

## 10. Credit reporting

You agree that we may report information about this loan, including on-time and missed payments, to credit reference bureaus licensed in Uganda and to UMRA's credit reporting system.

## 11. Changes

We will not change the interest rate, fees or terms of this loan without your agreement.

## 12. Complaints

Contact us: phone +256 754 739217, WhatsApp +256 754 739217, email [TBC: support email]. We acknowledge your complaint within 3 working days and give a final answer within 14 days [TBC: confirm]. If you are not satisfied, contact **UMRA**: toll-free 0800 111 449, complaints@umra.go.ug.

## 13. Other terms

Our Terms and Conditions and Privacy Policy also apply. If they differ from this agreement, this agreement applies to this loan. This agreement is governed by the laws of Uganda.

## 14. Acceptance

You accept this agreement in the LendWise app by typing or confirming this sentence:

> **`{{offer.confirmation_text_required}}`**
>
> (for example: "I understand I will repay UGX 115,000 by 15 December 2026")

By doing so you confirm that you have read this agreement and the Key Facts, that you understand the total amount you will repay, and that you agree to it. Your acceptance is recorded with the date and time (`{{offer.accepted_at}}`) and is your electronic signature. You can download a copy of this agreement in the app at any time.
