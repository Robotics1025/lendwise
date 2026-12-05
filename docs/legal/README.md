# Legal documents (internal notes)

> **Every document in this folder is a DRAFT — for review by Ugandan counsel and the company before publication.**
> Interpreting the law is a human checkpoint (AGENTS.md). Nothing here is legal advice, and none of it is approved lending policy.

These files are written for borrowers: plain English, short paragraphs, Uganda-specific. Sources are listed here, not in the borrower-facing text.

## The documents

| File | What it is | Where it is shown | In the mobile app |
|---|---|---|---|
| [privacy_policy.md](privacy_policy.md) | Full privacy policy under the DPPA 2019 | Website, portal, app | `mobileapp/assets/legal/privacy_policy.md` |
| [terms_and_conditions.md](terms_and_conditions.md) | Terms of use for the app and website | Website, portal, app | `mobileapp/assets/legal/terms_and_conditions.md` |
| [data_protection_notice.md](data_protection_notice.md) | Short layered notice at sign-up, plus the five consent texts | Sign-up screens | `mobileapp/assets/legal/data_protection.md` (sections 1 and 2 only) |
| [loan_agreement.md](loan_agreement.md) | Loan agreement template, filled from the offer | Offer screen, before acceptance; downloadable after | `mobileapp/assets/legal/loan_agreement.md` |
| [collections_policy.md](collections_policy.md) | How we remind and collect, fairly | Website, app help | not yet |
| [cookie_notice.md](cookie_notice.md) | Cookies and browser storage on the websites | Website and portal footers | n/a |

The mobile copies are the borrower-facing text only. When a document here changes, copy it again and bump its version.

Placeholders:

- `[TBC: ...]` is a company fact or a decision still needed. A production build must fail while one remains (the web apps already do this for `[TBC]` in `src/content/legal.ts`).
- `{{...}}` in the loan agreement is filled from the offer (`OfferView` / `QuoteView` field names).

## Consent versions

`backend/config/consents.json` names the version of each notice; every recorded consent stores the version the borrower saw (`POST /v1/me/onboarding`).

| Consent kind | Version | Text |
|---|---|---|
| `privacy_notice` | `privacy_notice-2026-11-draft` | data_protection_notice.md §1 and the "Privacy notice" consent (§2); full detail in privacy_policy.md; also covers agreeing to terms_and_conditions.md |
| `credit_reference_check` | `credit_reference_check-2026-11-draft` | data_protection_notice.md §2 "Credit reference check" |
| `accurate_information` | `accurate_information-2026-11-draft` | data_protection_notice.md §2 "Accurate information" |
| `identity_verification` | `identity_verification-2026-11-draft` | data_protection_notice.md §2 "Identity verification" |
| `marketing` | `marketing-2026-11-draft` | data_protection_notice.md §2 "Marketing" (optional) |

Other document versions (not recorded as consents yet): `terms-2026-11-draft`, `loan-agreement-2026-11-draft`, `collections-policy-2026-11-draft`, `cookie-notice-2026-11-draft`.

**Gap:** acceptance of the Terms and Conditions is recorded only through `privacy_notice` (the portal's "I agree to the Terms & Conditions and acknowledge the Privacy Notice" box). Counsel may want a separate `terms` consent kind with its own version. Acceptance of each loan agreement is recorded by origination (`accepted_at` and the confirmation sentence), but the agreement version is not stored with it yet.

## Data-rights requests

Borrowers make access, correction, deletion and withdraw-consent requests in the app (`POST /v1/me/data-requests`, ADR 0013). Staff (admin, operations) record the outcome; auditors can read the queue. Requests are due 30 days after receipt. Deletion requests carry a notice that loan records are kept for the retention period. Fulfilment (exporting, correcting, deleting) is manual for now.

## Review checklist for counsel and the company

Fill in the facts:

- [ ] Company legal name, registration number, physical address
- [ ] UMRA money-lender licence number, and whether UMRA's digital-lending licence also applies
- [ ] PDPO registration number; Data Protection Officer name and email
- [ ] Support phone, WhatsApp and email; effective dates

Decide the legal points:

1. **Retention.** Is 7 years after the last loan closes right? The Anti-Money Laundering Act 2013 (s.7, as amended in 2017) is commonly cited as requiring 10 years for identity and transaction records, if money lenders are accountable persons. Confirm the period, and the 2-year and 90-day periods for rejected applicants and ID images.
2. **Cross-border transfer (DPPA s.19, Reg. 30).** Which basis is relied on for Supabase (Frankfurt), Firebase, Cloudflare, Gmail and Flutterwave: equivalent protection, consent, or both? Is any PDPO notification needed? Data processing agreements with each provider.
3. **Response deadline for data requests.** The product commits to 30 days. Confirm against the DPPA and the 2021 Regulations (secondary sources disagree; one says correction and deletion decisions are due sooner).
4. **Special personal data.** Financial information is special personal data (DPPA s.9). Confirm the legal basis for processing it and whether explicit consent wording is needed.
5. **Automated decisions.** Identity checks can run automatically (ADR 0011). Confirm what the policy must say about automated decision-making and the right to human review.
6. **Interest-rate disclosure.** Whether to state the money-lender interest cap (Legal Notice No. 21 of 2024, reported as 2.8% per month; reported to be under court challenge) and whether fees count toward it.
7. **Late payment and default.** Wording of the UMRA cap on default interest (≤ half the initial interest, DLG para 14), the total-recovery cap, and the Act s.86 ban on compounding and on raising the rate on default. No late charge may be shown unless an approved policy sets it.
8. **Complaints timeline.** UMRA consumer protection guidelines (2019) say a final response within 2 weeks; the digital lending guidelines (2024) say 30 days. The drafts use 3 working days to acknowledge and 14 days to answer.
9. **Cooling-off.** Thresholds (UGX 3M and 1 year) and the maximum cancellation charge (5%) under the 2019 guidelines para 6(6).
10. **Credit reference.** Which bureaus; how UMRA's credit reporting mechanism works for money lenders; consent wording (DLG para 10 puts it in the loan agreement); notice before negative reporting.
11. **References / contacts.** UMRA DLG para 15.1(c) bans calls or messages to contacts not party to the loan. The drafts allow contacting a borrower-chosen reference only to ask the borrower to get in touch, without mentioning the debt. Confirm this is allowed, or remove it.
12. **Contact hours.** The drafts use 8am–7pm, not Sundays or public holidays. Confirm.
13. **Location.** The Android app requests coarse location. Confirm the purpose, when it is asked, and whether it is stored; Google Play's financial services policy also restricts location use.
14. **Push notifications and Firebase regions.** Confirm push is in use and the processing regions of each Google service.
15. **Children.** 18+ only; confirm the handling of an applicant found to be under 18.
16. **Languages.** UMRA requires disclosures in the borrower's preferred official language; plan Luganda/Swahili translations.
17. **Limitation of liability** clause in the Terms (section 11).
18. **Electronic acceptance.** Confirm the confirmation sentence plus timestamp is enough under the Electronic Transactions Act 2011 and Electronic Signatures Act 2011.

## References

Statutes and regulations:

- Data Protection and Privacy Act, 2019 (Cap. 97 in the revised edition): ULII, https://ulii.org/akn/ug/act/2019/9 ; Parliament, https://bills.parliament.ug/attachments/Data%20Protection%20and%20Privacy%20Act%202019.pdf
- Data Protection and Privacy Regulations, 2021 (registration Reg. 13, transfers Reg. 30, breaches Reg. 33): summary in DLA Piper, https://www.dlapiperdataprotection.com/index.html?t=law&c=UG
- Tier 4 Microfinance Institutions and Money Lenders Act, 2016 (s.86 compound/default interest, s.87 receipts and records, s.89 harsh transactions, s.92 misleading inducement): https://budget.finance.go.ug/sites/default/files/Tier%204%20Microfinance%20Institutions%20%26%20Money%20Lenders%20Act%202016-GAZETTED.pdf
- Legal Notice No. 21 of 2024 (money-lender interest cap): ENSafrica, https://www.ensafrica.com/news/detail/9425/uganda-introduces-interest-rate-cap-for-money ; Afriwise, https://www.afriwise.com/blog/uganda-introduces-interest-rate-cap-for-money-lenders
- Anti-Money Laundering Act, 2013 and Amendment Act, 2017 (record keeping): ULII, https://ulii.org/en/akn/ug/act/2013/12 ; amendment, https://bills.parliament.ug/attachments/ACT%20-%20THE%20ANTI%20MONEY%20LAUNDERING%20(%20AMENDMENT%20)%20ACT,2017.pdf

Regulator guidance:

- UMRA Digital Lending Guidelines, 2024 (paras 9 data, 10 credit reporting, 12(4) disclosure, 14 default interest, 15 collections, 16 receipts, 17 complaints, 19 key information, 20 terms, 22 changes): https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf
- UMRA Financial Consumer Protection Guidelines for Tier 4 institutions, 2019 (paras 6 fair treatment and cooling-off, 8 disclosure, 9 complaints): https://umra.go.ug/wp-content/uploads/2023/04/FINANCIAL-CONSUMER-PROTECTION-GUIDELINES-FINAL-TWO.pdf
- Bank of Uganda Key Facts Document for loans (format reference): https://bou.or.ug/bouwebsite/bouwebsitecontent/FinancialInclusion/Key-fact-documents/KFD_Loans_August-22-2020.pdf
- Google Play Financial Services policy: https://support.google.com/googleplay/android-developer/answer/9876821

Background:

- Internal research with further sources: docs/research/2026-10-24-east-africa-digital-lenders.md (sections 3.3–3.8)
- Open client questions: docs/client-questions.md
- First DPPA criminal conviction of a loan app (2025): https://lexafrica.com/2025/09/uganda-data-protection-conviction-digital-privacy-enforcement-africa/
