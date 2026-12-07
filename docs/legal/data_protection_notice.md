> **DRAFT — for review by Ugandan counsel and the company before publication.**
> Not legal advice. Do not publish or show to borrowers until approved.
> Consent versions: see the tag after each consent below and `backend/config/consents.json`.

# Your data at LendWise: the short version

This is shown when you sign up. The full **Privacy Policy** has the details: [Read the full Privacy Policy](privacy_policy.md).

## 1. Key points (version `privacy_notice-2026-11-draft`)

**Who we are.** LendWise is run by Goodison Park Company Limited, a money lender licensed by UMRA (licence [TBC: UMRA licence number]) and registered with the Personal Data Protection Office (registration [TBC: PDPO registration number]).

**What we collect.** Your phone number, name, NIN, ID card number, date of birth, gender, address, photos of your ID card, a selfie, your answers about work and income, your mobile money number, your loan and repayment history, and basic device data. Approximate location only if you allow it.

**What we never collect.** We never read your contacts, SMS messages or call logs. If you choose someone as a reference, only that one name and number is shared.

**Why.** To check who you are, decide if we can lend to you responsibly, pay out and collect loans, keep you and your account safe, and meet the law.

**Who sees it.** Our service providers (for SMS codes, hosting, our database, ID checks, mobile money and email), credit reference bureaus, and regulators when the law requires. We never sell your data and never publish anything about your debt.

**Outside Uganda.** Our database is in Frankfurt, Germany (EU). Some providers work from other countries. We protect your data with contracts and encryption.

**How long.** Loan records: while your account is open and for 7 years after your last loan closes. Applicants who never borrowed: 2 years. ID photos: deleted 90 days after a rejection or account closure, unless needed for a dispute. [TBC: counsel to confirm periods.]

**Your rights.** See, correct or delete your data, object, withdraw consent, and complain to the PDPO. In the app: Profile > Privacy > My data requests [TBC: confirm path]. We answer within 30 days.

**Contact.** Data Protection Officer: [TBC: Data Protection Officer name], [TBC: Data Protection Officer email].

## 2. Consent texts

Each box is shown separately and is **not ticked** in advance. The first four are needed to open an account and apply for a loan; marketing is optional. The version tag is stored with your answer and the time you gave it.

### Privacy notice (required) — `privacy_notice-2026-11-draft`

> I have read the LendWise Privacy Notice and Privacy Policy and I agree to the Terms and Conditions. I agree that LendWise may use my personal data, including my financial information, as described there, and may store it with its service providers outside Uganda, including in the European Union.

### Credit reference check (required) — `credit_reference_check-2026-11-draft`

> I agree that LendWise may check my credit history with credit reference bureaus licensed in Uganda, and may report how I repay my loans, including any missed payments, to those bureaus and to UMRA's credit reporting system.

### Accurate information (required) — `accurate_information-2026-11-draft`

> I confirm that the information I give LendWise is true and complete, and that the mobile money number I give is registered in my own name. I understand that giving false information may lead to my application being refused or my account being closed, and may be an offence.

### Identity verification (required) — `identity_verification-2026-11-draft`

> I agree that LendWise may check my name, NIN, ID card number and date of birth against the national register held by the National Identification and Registration Authority (NIRA), through its verification provider, and may keep photos of my ID card and my selfie to verify who I am and prevent fraud.

### Marketing (optional) — `marketing-2026-11-draft`

> Yes, send me news and offers from LendWise by SMS, push notification and email. I can stop these at any time in the app.

## 3. Notes for the product team (not shown to borrowers)

- Show section 1 before the consent boxes, with a link to the full Privacy Policy.
- Use plain language and a readable font size (UMRA consumer protection guidelines ban hiding material facts in small print).
- Offer the notice in Luganda and other languages once translations are approved. [TBC]
- Withdrawing a required consent later is handled as a `withdraw_consent` data request; it may mean we cannot give new loans, but it never cancels an existing loan agreement.
