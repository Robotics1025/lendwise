# Knowledge base gaps

Facts the articles leave out on purpose, because the source is a placeholder, a draft or
undecided. Each needs an owner decision before the number or name can go into an article.
This file and `index.md` are not articles (no front matter); the article loader should skip them.

## Loan terms and prices

1. **Loan amounts.** Smallest and largest loan come from `config/dev-seed-products.json`
   (DEV FIXTURE, not policy). Articles say "the screen shows the range".
2. **Interest rate and fees.** The seeded 2.5% a month with no fees is a placeholder. The
   2.8% monthly ceiling (`INTEREST_CAP_MONTHLY`, ADR 0007) is not quoted because whether fees
   count toward it is an open compliance question.
3. **Loan term.** The owner decided every loan has a full-repayment period of at least 61 days,
   but the seeded `quick-loan` still offers 7, 14 and 30 days and the app picks the day product
   first. No article states a term; they point to the offer screen. The real list of terms is
   needed.
4. **Early repayment.** How interest is reduced when a loan is repaid early is `[TBC]` in
   `docs/legal/terms_and_conditions.md` and `loan_agreement.md`. In code the balance is total
   repayable minus payments, so nothing is reduced today. Articles only say there is no early fee.
5. **Card payment fees, refunds and chargebacks.** Not handled (ADR 0017).

## Limits

6. **Limit ladder amounts and number of levels.** `config/dev-seed-limit-policy.json` is a
   PLACEHOLDER. Articles give the rules (up one level per loan repaid on time) but no amounts.
7. **Default and limit cuts.** `default_after_days` is a placeholder, and servicing never
   reports a default to credit, so no article says a limit can drop or be frozen.

## Timings

8. **Offer validity.** `offer_validity_days: 7` in `config/origination.json` is a "working
   default, not approved policy". Articles say the offer screen shows the time left.
9. **Decision time.** `sla_business_hours: 24` (same file, working default). Articles point to
   the "Expect a decision by" date on the application screen.
10. **ID check time ("usually within a day") and payout time ("usually within minutes").**
    These come from app text only; no service level backs them. Articles repeat the app wording.
    Confirm or change.
11. **Support reply time.** The app and the ticket acknowledgement say "within a few hours";
    ADR 0016 lists reply-time targets as open. Not stated in articles.
12. **How long a Mobile Money repayment may stay "Waiting".** No maximum exists in code (only
    card checkouts expire, after 30 minutes). Articles say "a few minutes" (app wording) and
    tell the borrower to contact us.
13. **Late card payment.** A card paid after the 30-minute expiry is charged but not credited
    until staff reconcile by hand (ADR 0017). No process or time promise exists.

## Contacts and company facts

14. **Support phone, WhatsApp, email and opening hours.** All PLACEHOLDER in
    `mobileapp/lib/core/config/support_contacts.dart`. Articles name the buttons only.
15. **Company legal name, UMRA licence number, PDPO registration, office address, Data
    Protection Officer name and email.** `[TBC]` in `docs/legal/*`.
16. **UMRA complaint contacts** (toll-free 0800 111 449, complaints@umra.go.ug) are quoted in
    `how-to-complain` from the DRAFT legal documents. Confirm before launch.
17. **PDPO complaint contact details.** `[TBC]`; the article names the office only.
18. **Credit reference bureaus.** Names are `[TBC]`; whether repayment history is reported
    is not built. No article mentions credit bureau reporting.

## Complaints, collections and privacy

19. **Complaint timelines.** "Acknowledge in 3 working days, final answer in 14 days" is
    `[TBC: confirm]`. Left out.
20. **Late payment charges.** None are applied in code (ADR 0010: needs an approved policy).
    Articles say only that any charge must be in the loan agreement.
21. **Collections practice.** Contact hours, calls per day, payment plans, hardship pause,
    recovery agents and legal action are `[TBC]` in `docs/legal/collections_policy.md`. Articles
    promise only what the app itself says (no shaming, no threats, no contact with family or
    friends, tell us early).
22. **Data request answer time (30 days) and retention periods (7 years proposed).** Both
    need compliance approval (ADR 0013). Articles say the app shows the respond-by date and
    "the legal retention period".
23. **All legal documents are DRAFT** and the reason-code and notification wording are drafts
    awaiting client approval. Article wording follows them and must be re-checked on approval.

## Features with no answer yet

24. **SMS notifications.** No SMS provider is chosen (`NOTIFY_SMS`, ADR 0012), so loan SMS are
    not sent in production yet. Articles do not promise an SMS (sign-in codes are separate and
    go through Firebase).
25. **Changing the sign-in / payout number, or a lost phone.** No flow exists in the app or
    API. Articles send the borrower to Help.
26. **Changing name or address after onboarding.** No screen found. Articles send the
    borrower to Help.
27. **Declining an offer early.** There is no decline endpoint; the offer stays open until it
    expires and blocks a new application. Articles send the borrower to Help.
28. **Referral rewards.** None defined ("nothing rewards it yet").
29. **Correction and withdraw-consent data requests.** The API supports them; the app only
    offers access and deletion. Articles send the borrower to Help.
30. **Live payouts and live card payments** need human sign-off (`LENDING_PAYOUTS_APPROVED`).
    Until then every payout is held, which the payout articles cannot explain to a borrower.
31. **Languages.** English only; translations are open (ADR 0012).
