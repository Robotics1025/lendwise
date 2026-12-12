# LendWise borrower app: flow gap analysis

- Date: 2026-11-14
- Scope: Flutter borrower app (`mobileapp/lib`), the API it calls (`backend/src/lending`), the public site (`apps/website`). Read-only review: no code was changed.
- Method: read the router and every feature screen, followed each `context.go/push` and API call, and compared what the app shows with what the backend returns. Then compared with official rules (Google Play, UMRA) and with what other lenders publish.
- Labels: **[verified]** means checked in code or in an official source. **[unverified]** means taken from secondary sources or inferred, and needs confirming.
- Priority: **Must** = blocks launch (store rejection, a regulatory breach, or a broken money path). **Should** = fix before scaling. **Nice** = polish.

---

## 0. Summary

The core journey works from start to finish: sign-in → ID → questions → quote → apply → staff decision → accept → payout → repay. The main gaps are:

1. **Store and regulation blockers.**
   - The app offers 7, 14 and 30-day loans, which Google Play bans.
   - The release manifest contains storage permissions that Play prohibits for loan apps.
   - Licence and regulator details are missing from the app.
   - All legal texts are unapproved drafts full of `[TBC]`.
   - No privacy-policy or account-deletion web page exists.
2. **Dead links and links to the wrong place.**
   - "Decline offer" does not call the API.
   - The Terms and Privacy links on sign-in cannot be tapped.
   - "Read the loan agreement" opens a template full of `{{placeholders}}`.
   - The receipt shows the wrong "Paid from" number.
   - Payment Methods says cards are "coming soon", but Repay offers card payment.
3. **Missing disclosures at the offer step.**
   - No APR that includes fees.
   - Interest basis, total cost of credit and complaints route are not shown on the offer screen.
   - Collection agents are not named.
4. **Consent and reference contacts.**
   - Four required consents are bundled into one checkbox.
   - Two reference contacts are collected without asking those people to confirm, which UMRA requires.

---

## 1. Rules that shape the flow (sources)

### 1.1 Google Play Financial Services: Personal Loans policy
Source: https://support.google.com/googleplay/android-developer/answer/9876821 [verified, fetched 2026-11-14]

| Requirement | Policy wording (short) | LendWise status |
|---|---|---|
| Financial features declaration form | "Any app that contains any financial features must complete the Financial features declaration form" | Not done: the app is not on Play yet (`SupportContacts`/`AppListing` say "PLACEHOLDER until the Play Store listing exists", `mobileapp/lib/core/config/support_contacts.dart`). **Must** |
| App category = Finance | required | Not set yet. **Must** |
| Min and max repayment period in the store listing | required in app metadata | No listing. **Must** |
| No full repayment in 60 days or less | "We do not allow apps that promote personal loans which require repayment in full in 60 days or less." Applies to all countries; Uganda has no exemption | **FAILS.** `quick-loan` uses `term_unit: day`, `allowed_terms: [7, 14, 30]` with a single repayment (`backend/config/dev-seed-products.json`; ADR 0007 makes day products the norm). The amount screen picks the day product first: `products.firstWhere((item) => item['term_unit'] == 'day', ...)` (`mobileapp/lib/features/loan_application/loan_amount_screen.dart` `_load`). **Must** |
| Maximum APR (interest plus fees) in the listing | "Maximum Annual Percentage Rate (APR), which generally includes interest rate plus fees" | Backend `annual_interest_rate = monthly × 12` (`backend/src/lending/origination/domain/quote.py`). That is a nominal rate and leaves out fees. No APR is shown anywhere. **Must** |
| Representative example of total cost | principal and all fees | Not written. The quote API already returns the numbers needed. **Must** (listing text) |
| Privacy policy URL | required | `apps/website` renders no privacy page ("no page renders them yet", `apps/website/src/content/legal.ts`). The in-app text is a DRAFT. **Must** |
| Prohibited permissions: READ/WRITE_EXTERNAL_STORAGE, READ_MEDIA_IMAGES/VIDEO, READ_CONTACTS, ACCESS_FINE_LOCATION, READ_PHONE_NUMBERS, QUERY_ALL_PACKAGES | "prohibited from accessing sensitive data, such as photos and contacts" | **FAILS.** The merged release manifest (`mobileapp/build/app/intermediates/merged_manifests/release/processReleaseManifest/AndroidManifest.xml`) contains `WRITE_EXTERNAL_STORAGE` (maxSdk 28) and `READ_EXTERNAL_STORAGE` (implied, no maxSdk), both from `camera_android_camerax` (manifest-merger report). It also has `RECORD_AUDIO`, which is not used. Fix: add `tools:node="remove"` entries in `android/app/src/main/AndroidManifest.xml`. READ_CONTACTS is **not** requested: the contact picker uses the system picker (`credit_questions_screen.dart` `_pickContact`). Location is COARSE only. **Must** |

### 1.2 Google Play account deletion
Source: https://support.google.com/googleplay/android-developer/answer/13327111 [verified]

| Requirement | LendWise status |
|---|---|
| In-app path to delete the account | Present: Settings > "Delete my account" posts `POST /v1/me/data-requests {kind: deletion}` (`settings_screen.dart` `_requestData`, `app_state.dart` `requestData`). Staff handle it by hand. OK. |
| Web link where users can ask for deletion without reinstalling | **Missing.** No page on `apps/website`. **Must** |
| Data deletion questions in the Data safety form | Not done. **Must** |
| Data safety form: declare collection of phone number, name, NIN, photos (ID and selfie), approximate location, financial info, device IDs (FCM token), and sharing with Firebase, ioTec, Flutterwave and credit bureaus (as listed in `assets/legal/privacy_policy.md` §6) | Not done. **Must** |

### 1.3 UMRA Digital Lending Guidelines for Tier 4 MFIs and Money Lenders (January 2024)
Source: https://umra.go.ug/wp-content/uploads/2024/03/DIGITAL-LENDING-GUIDE-LINES-FOR-UMRA-2024.pdf [verified: text extracted and read]

| Clause | Rule | LendWise status |
|---|---|---|
| 9(2) | Do not share customer information without consent | Consent is captured, but bundled (see §3.6). **Should** |
| 9(3) | No access to the contact list, frequently dialled contacts or messages "as a way of e-KYC or delinquency management" | Met. No READ_CONTACTS or READ_SMS permission. The privacy text states this. ✔ |
| 11(2) | "indicate its business address in the digital channel" | **Missing.** The address is `[TBC]` in every legal file. No in-app "About / Licence" screen. **Must** |
| 12(4)(a–e) | Clear disclosure of fees and when they apply, the interest rate **and whether it is on a reducing balance**, the **total cost of credit**, due dates, and the **complaint procedure** | Partly met. The pre-agreement shows interest, fees and total to repay (`loan_offer_screen.dart` `_agreement`). It does **not** show interest basis, a "Total cost of credit" line or the complaints procedure. The final offer screen (`offer_review_screen.dart`) shows no interest rate at all. **Must** |
| 13.1 | Reasonable steps to check ability to repay | Credit questions collect income (`credit_questions_screen.dart`). Staff decide (ADR 0005). ✔ |
| 14(1) | Default penalty interest no more than half the initial interest. Total recovery capped | No penalty logic exists in `servicing/domain/loan.py`. Yet the Help FAQ promises "Late charges are simple interest only, never compounded, and capped" (`help_screen.dart`). The text and the system disagree. **Should** |
| 15.1(c) | No calls or messages to contacts who are not party to the loan | The Overdue screen says "We never contact your family or friends about your loan" (`loan_screens.dart` `OverdueScreen`). But onboarding collects a "Family contact" and a "Reference contact" (`credit_questions_screen.dart`). State plainly what they are used for. **Should** |
| 15.1(f–g) | Name the approved recovery agents **when the loan is granted**. Tell the borrower by SMS or email before an agent makes contact | **Missing**, both from the offer screen and from the agreement template. **Must** |
| 16.1 | Issue e-receipts or instant messages | Receipt screen and notifications exist. ✔ (but see the receipt bug in §3.12) |
| 17(1–3) | Complaints channel, sent to customers. Resolved within 30 days. Records kept | Support tickets exist (`/v1/me/support/tickets`). No "complaint" category. No 30-day promise in the app. UMRA escalation (0800 111 449) appears only in the draft T&Cs. Contact numbers are placeholders (`support_contacts.dart`, `placeholder = true`). **Must** |
| 19.1(d–e) | State that it is regulated, and its licensed identity, on all channels | **Missing** in the app UI. Only in draft legal text with `[TBC]`. **Must** |
| 19.1(f) | Teach customers to keep their NIN and personal details safe | Partly met: "We will never ask for your PIN" appears in the T&Cs only. **Nice** |
| 20(3) | Ask for "only one or two contact numbers to be used as guarantors", with **confirmation from the stated contact** processed electronically with evidence | Two contacts are collected. **No confirmation** from the contacts. The app only says "Let them know you named them." **Must**: either add an SMS confirmation from each contact, or stop collecting contacts. |
| 21 | No false or incomplete statements about rate or cost | Home tile says "Every shilling shown". The intro promises "Know exactly what you'll repay". With no APR and no penalty disclosure, these claims are at risk. **Should** |
| 22(1) | No change to charges or limits without the customer's consent | Limit changes come from the ladder. OK. |

### 1.4 Interest cap
Legal Notice No. 21 of 2024 caps money-lender interest at **2.8% per month (33.6% a year)**. Sources: https://www.mondaq.com/fund-finance/1548142/uganda-introduces-interest-rate-cap-for-money-lenders, https://monitor.co.ug/uganda/news/national/govt-caps-interest-rate-charged-by-money-lenders-to-2-8-per-cent-4827930 [verified in secondary sources; gazette not read].

The backend refuses products above `INTEREST_CAP_MONTHLY` (default 2.8), per ADR 0007 [verified in ADR text]. Whether fees count toward the cap is still open (ADR 0007 §6). **Must** (client and counsel decision before pricing).

### 1.5 Uganda Data Protection and Privacy Act 2019
Sources: https://lexafrica.com/2025/09/uganda-data-protection-conviction-digital-privacy-enforcement-africa/, https://www.michalsons.com/blog/case-study-quickloan-privacy-violation-in-uganda/79120 [secondary; Act text not read: **unverified** detail]

- Registration with the PDPO is required. Its first criminal conviction (2025) was against a lender for not registering and for processing data without consent.
- LendWise's PDPO registration number is `[TBC]` in every legal file. **Must** (company action).
- The consent must be informed and specific. See the bundled checkbox in §3.6.

### 1.6 How other lenders do it (East Africa)
- **Fido Uganda** [Fido's own page; https://ug.fido.money/blog-posts/how-loan-apps-work-in-uganda]:
  - Flow: phone OTP → profile and ID → selfie → permissions → apply within limit → instant decision → mobile money.
  - First loans are typically UGX 45k–75k. "Every loan you repay on time increases your score."
  - The page calls loan apps "regulated by UMRA". Its listings carry USSD merchant codes so people can repay outside the app (Airtel `*185*9#` merchant 4312373, MTN `*165*4*4#` code fido1) [listing-era data, **unverified** now].
- **Uganda Play listings** (Pay24, Quicksente, SweetLoan, Zone Lend) state the "minimum repayment period 61–92 days, maximum 180–365 days, max APR X%" and give a worked example in the listing [third-party mirrors: https://apptopia.com/google-play/app/com.madradavid.pay24/about, https://appgoblin.info/apps/com.fast.quickloan.sente.digital.instant; **unverified** against Play].
- **Branch and Tala** moved Kenya products to a ≥61-day minimum after the 2019 Play rule [https://www.dignited.com/52019/no-more-quick-loans-from-branch-tala-as-google-sets-minimum-repayment-period-at-60-days].
- **Common patterns** [general market knowledge, **unverified** per app]:
  - Instant or automated decisions.
  - USSD or paybill repayment as well as in-app repayment.
  - Repayment reminders before the due date (D-3, D-1, D0).
  - A licence statement in the app footer or About screen.
  - PIN entry to accept an offer.
  - Rejection reasons with a "try again after" date.
- **MoKash (MTN), M-Shwari, KCB M-Pesa** are wallet-embedded (USSD or MoMo app). There is no separate KYC because the telco's KYC is reused. They are not directly comparable for onboarding, but they set users' expectation of a near-instant decision and auto-deduction [**unverified**].

---

## 2. Route map (actual)

`mobileapp/lib/core/router/app_router.dart`:

```
/                      Splash → restoreSession → biometric gate → /dashboard/home | /auth/login (returning) | /auth/start
/auth/start            3 intro slides → /auth/login
/auth/login            phone → SMS code (Firebase) → PIN create/enter/reset → /auth/welcome (first time) | /dashboard/home
/auth/welcome          "Welcome" → location sheet (client-side Uganda check) → /dashboard/home
Shell tabs             /dashboard/home | /dashboard/help (SupportTab chat) | /dashboard/menu (+/applications) | /dashboard/profile
/kyc/documents         ID front → ID back → NIN/card → selfie → personal details → address+consent → submit → /kyc/questions
/kyc/questions         ~21 questions → PUT credit-profile → /kyc/documents (waiting page)
/loan/choose-amount    amount (day product preferred, longest term) → POST quote → /loan/offer (extra)
/loan/offer            purpose → plan (term picker) → pre-agreement → POST application → ApplicationProcessingScreen (polls)
/applications/:id      offer review: accept (POST acceptance) / decline (no API)
/loans, /loans/:id, /repay, /repay/waiting, /receipt/:pid, /overdue, /payout-help, /transactions
/credit/level, /invite, /notifications, /support/history, /support/tickets/:id
/profile/settings|security|payment-methods|help, /legal, /legal/:slug
```

---

## 3. Step-by-step findings

### 3.1 Install → splash → intro
- **Now:**
  - `splash_screen.dart`: restores the session, applies the optional biometric gate, and routes on.
  - `get_started_screen.dart`: 3 auto-advancing slides with Skip.
  - A device that has seen Welcome before skips the intro (`welcomeSeen`).
- **Real apps:** the same, plus a licence line on the first screen (UMRA 19.1(d)). Fido lists "regulated by UMRA" [§1.6].
- **Gaps:**
  - No "Licensed by UMRA, licence no. …" anywhere in the onboarding UI. **Must**
  - Slide 3 says "Know exactly what you'll repay before you apply". That is acceptable only once an APR and the penalty terms are shown (§3.9). **Should**
- **Wrong links:** none found. Back on the intro exits the app, which is correct.

### 3.2 Phone sign-in (Firebase SMS) and PIN
- **Now:**
  - `phone_sign_in_screen.dart`, `sms_code.dart`, `data/phone_auth.dart`.
  - Sends `POST /v1/auth/phone/status`, then `/v1/auth/phone` or `/reset-pin`.
  - Has an optional referral code and an optional marketing tick box.
  - Fake SMS only works in non-release builds (`fakeSmsEnabled = !kReleaseMode && ...`) ✔.
- **Real apps:** OTP, then PIN with a confirm step. They show tappable Terms and Privacy links, often with a required checkbox at sign-up.
- **Gaps / broken:**
  - **"Terms of Service" and "Privacy Policy" look like links but cannot be tapped.** They are plain `TextSpan`s with an underline and no `recognizer`; there is no `TapGestureRecognizer` anywhere in `lib/`. A borrower "agrees" to documents they cannot open. **Must**
  - New PIN is entered once with no confirmation (comment: "One entry is enough"). A mistyped PIN means a reset (SMS plus optional NIN). **Should**
  - PIN reset needs only the SMS code plus a NIN *if one was added*: "If you have added your National ID, enter its number first." For accounts without a NIN, a SIM-swap takeover needs only the SMS. Check the server side (`/v1/auth/phone/reset-pin`) for lockout and NIN enforcement once KYC is done [**unverified** server behaviour]. **Should**
  - Only a 4-digit PIN. Common in this market. **Nice** to allow 6 digits.
- **Linked wrongly:** none beyond the dead links.

### 3.3 Welcome + location
- **Now:** `welcome_screen.dart`. Asks for coarse location and runs a bounding-box "in Uganda" check on the device. Says "We do not save your location." The flow continues even if the user is outside Uganda.
- **Gaps:**
  - The check is cosmetic: nothing reaches the backend and nothing blocks borrowing. Either enforce it on the server or drop the claim of "confirm you are in a supported area". **Should**
  - The home-address form also uses location (`home_address_form.dart`, `DeviceAddressLocator`) to fill in the address. That conflicts with "Checked on this phone only" only if the coordinates leave the device. The address *text* is sent, which is fine. The privacy policy still says "[TBC: confirm ... whether it is stored]". **Should** (fix the wording).

### 3.4 Home
- **Now:**
  - `home_screen.dart` plus `borrower_status.dart` work out 11 stages from the KYC status, loans and applications.
  - Home refreshes when the app resumes.
  - `startBorrowing` enforces one loan at a time (ADR 0018) and shows an "illegal use" confirmation sheet.
- **Gaps:**
  - **No "rejected" stage.** After a refusal the card falls back to "Ready to borrow" with no reason and no cooling-off date. The borrower can re-apply at once with no guidance. The backend returns `decision.reason_codes` to borrowers (`origination/application/views.py` `DecisionView`), but the app never shows them (`offer_review_screen.dart` shows a generic "We could not approve…"). **Should**
  - No stage for a loan in default or written off. `BorrowerStage` covers only `active` with `days_overdue`. ADR 0007 describes a default freeze, but nothing shows it. **Should**
  - "GET IT NOW" (all caps) on the first-offer sheet is pushy. **Nice**
- **State refresh:** good (resume refresh, `refreshDashboard` after apply, accept and repay).

### 3.5 ID verification: photos, NIN/card, selfie, personal details, address
- **Now:** `identity_submission_screen.dart`, a single screen holding all steps:
  1. `id_front`
  2. `id_back` (with ML Kit OCR prefill, `id_reader.dart`)
  3. NIN and card number
  4. selfie (`face_capture_screen.dart`, blur/dark check plus one-face check)
  5. personal details (names, date of birth, gender, mobile-money number)
  6. address with consent

  On submit it calls `PUT /v1/me/identity`, `POST /v1/me/onboarding`, then `POST /v1/me/identity/submission`, and polls every 20 s while pending.
- **Real apps:** a progress bar with back between steps, retake on every photo, a liveness check (blink or turn), NIRA check, and a mobile-money name match (MTN and Airtel "get account holder name") before payout.
- **Gaps / broken:**
  - **No back between steps.** Every step's back arrow does `context.go('/dashboard/home')`. There is no `PopScope`, so Android back also leaves. Typed NIN, names and date of birth live in memory and are **lost**. Uploaded photos persist on the server, so returning resumes at the first unfinished document. There is no way to step back from "address" to "personal details", or from "details" to retake an ID photo. **Must**
  - **Cannot retake an ID photo once uploaded.** The page shown depends on `_uploaded.contains('id_front')`. After a rejection ("Fix details") the user goes straight to the NIN/card fields; there is no path to re-upload a blurred photo, although the Home card says "We could not read your photos". The link and the reason do not match. **Must**
  - The selfie check is image quality plus one face. There is no liveness check or face match on the device. Check whether the backend or ioTec does a face match (ADR 0011 "automatic identity review") [**unverified**]. **Should**
  - The mobile-money number is entered freely (defaults to the sign-in phone). The app does no name match before payout. The agreement says the number must be "registered in your name". **Should** (server-side MSISDN name lookup before disbursement).
  - The waiting page also shows briefly for `verified` (`if (_status == 'pending' || _status == 'verified')`), before `_load` redirects. **Nice**

### 3.6 Consents (inside the address step)
- **Now:** one checkbox, "I agree to the privacy policy, credit reference checks and verification of my ID, and my details are accurate." It sets all four required consents true (`'privacy_notice': _agreed, 'credit_reference_check': _agreed, ...`).
- **Gaps:**
  - Bundled consent contradicts LendWise's own draft notice: "Each box is shown separately and is **not ticked** in advance" (`assets/legal/data_protection.md` §2). The full consent texts are never shown. **Must**
  - Nothing in the checkbox can be tapped through to the policy. **Must**
  - Marketing consent was given earlier, on the sign-in screen (`appState.marketingOptIn`). Fine, but it is lost if the app restarts between sign-in and KYC, because it is held in memory only. **Nice**

### 3.7 Credit questions
- **Now:** `credit_questions_screen.dart`, about 21 one-per-screen questions: residence, dependants, education, employment, income, borrowing history, family and reference contact, email, "how did you hear". Ends with `PUT /v1/me/credit-profile` → `/kyc/documents`.
- **Real apps:** far fewer questions. Fido and Branch lean on device and mobile-money data [**unverified**]. Marketing questions are optional and asked later.
- **Gaps:**
  - Answers are held in memory only; leaving the screen loses them all. **Should**
  - Reference contacts need confirmation from the contact under UMRA 20(3) (§1.3). **Must**
  - "How did you hear about us" sits inside a credit assessment. Make it optional or move it. **Nice**
  - The order is odd. Home sends users to ID first; ID ends by pushing to questions; questions end on `/kyc/documents`, which then shows the waiting page. It works, but a user who leaves mid-questions comes back via Home → "Checking your ID" with questions unanswered. Does staff review need the credit profile? Home shows no "finish your questions" state. **Should**: add a `profileIncomplete` stage.

### 3.8 Loan amount
- **Now:**
  - `loan_amount_screen.dart` prefers the **day** product, clamps to `min(product.max, limit)`, and pre-fills the maximum.
  - The term is silently set to `allowed_terms.last`.
- **Gaps:**
  - The product choice is hard-coded to "first day product". When there are several products, the borrower cannot choose. **Should**
  - Pre-filling the maximum nudges people to over-borrow. Responsible-lending practice is to default lower [**unverified** norm]. **Nice**
  - Combined with §1.1, it promotes products that Play bans. **Must**

### 3.9 Purpose → plan/term → pre-agreement
- **Now:** `loan_offer_screen.dart`:
  - six purposes
  - a plan with a term picker that re-quotes
  - a pre-agreement listing lender "LendWise", borrower, purpose, interest, fees, amount received, total, repay-by, and "Interest is X% a month (Y% a year)"
  - "Read the loan agreement"
  - Confirm sends `POST /v1/loan-applications`.
- **Gaps / broken:**
  - **"Read the loan agreement" opens the generic draft template** `assets/legal/loan_agreement.md`. It contains literal `{{quote.principal}}`, `{{borrower.nin}}` and `[TBC: UMRA licence number]`, and a banner "Do not use with borrowers until approved". It needs to show a personalised agreement filled from the quote, from the server or rendered in the app. **Must**
  - "Lender: LendWise" should be the licensed legal entity (UMRA 18.2 and 24.1: the trade name must reflect the licensed name). **Must**
  - The plan shows only the final due date. For monthly products the instalment table (`quote.instalments`) is never listed. **Should** (Must for instalment products)
  - Not shown: APR including fees, `interest_basis`, `total_cost_of_credit`, late-payment terms ("set out in the loan agreement", which is the template), complaints channel, recovery agents. **Must**
  - The "Y% a year" figure is monthly × 12. Label it "nominal", or compute a true APR. **Must**

### 3.10 Processing → decision
- **Now:** `application_processing_screen.dart` polls `GET /v1/loan-applications/{id}`. On approval it goes to `/applications/{id}`; on rejection it shows "Not approved this time". A push prompt is offered (`maybeAskForPush`).
- **Gaps:**
  - Decisions are made by hand (ADR 0005). The UI says "Only one step away…", while the offer review says "Expect a decision by {sla_due_at}". Fine, but set expectations ("within one working day") on the confirm screen too. **Nice**
  - Rejection gives no reason (see §3.4). **Should**

### 3.11 Offer review → acceptance
- **Now:** `offer_review_screen.dart` shows you receive, total to repay, an expiry countdown, loan amount, amount sent, fees, interest, and the payment plan. It has a typed confirmation checkbox (`confirmation_text_required`) and a confirm sheet, then `POST .../offer/acceptance`.
- **Gaps / broken:**
  - **"Decline" calls no API.** After the confirm sheet it just runs `context.go('/dashboard/home')`, and there is no decline endpoint in the backend (`origination/presentation/http.py` routes: list/create/get/assignment/decision/offer/acceptance). The offer stays open, so Home still shows "Offer ready". `startBorrowing` then blocks a new application with "You already have an application… View application" until it expires. The sheet text "you can apply again whenever you are ready" is false. **Must**
  - No interest rate, APR or agreement link on this screen, where the binding acceptance happens. The pre-agreement had them, but that may have been days earlier. **Must**
  - No PIN or biometric step-up at acceptance. The legal record of acceptance rests on a session token only. **Should**
  - Expiry is shown, but no reminder is sent before it [**unverified**: check notification triggers]. **Nice**

### 3.12 Payout ("money sent")
- **Now:** loan `awaiting_payout` → Home "On the way"; `payout_failed` → `/loans/:id/payout-help` with contact actions.
- **Gaps:**
  - The payout-failed screen says "We will contact you" but gives no in-app way to correct the number. Support contacts are placeholders. **Should**
  - Send an SMS confirmation of payout as well as the push (UMRA 16.1 "instant messages") [**unverified**: check the notification channels]. **Should**

### 3.13 Repayments (full/part, MTN/Airtel, card)
- **Now:**
  - `repay_flow_screen.dart`: amount (full, amount due, or custom) → method (saved MoMo numbers, another number, card) → confirm. Sends `POST /v1/me/loans/{id}/repayments`.
  - Card opens Flutterwave hosted checkout in an in-app browser, then goes to `/repay/waiting`.
  - `repayment_screens.dart` waiting screen polls; the receipt screen allows sharing.
- **Gaps / broken:**
  - **Receipt shows the wrong source.** It always shows `InfoRow(payout ? 'Sent to' : 'Paid from', '${loan['pay_to']}')`. For a payment from "another number" or a card, this is wrong. The API returns `payment.pay_from` and `payment.method` (`servicing/application/views.py` `PaymentView`). **Must** (wrong data on a receipt)
  - **Contradiction:** Payment Methods says "Cards are coming soon…" (`payment_methods_screen.dart`), while Repay offers "Debit or credit card". **Should**
  - The card return page is a static HTML page "You can return to the LendWise app" (`servicing/presentation/http.py` `card_return`). There is no deep link back (`lendwise://app/loans/{id}`), so the user must close the Custom Tab by hand. **Should**
  - No USSD or merchant-code fallback shown (Fido and most Ugandan lenders publish one). Borrowers without data cannot repay. **Should**
  - No early-repayment saving shown (interest reduction is "[TBC]" in the T&Cs). **Should**

### 3.14 Overdue
- **Now:** `OverdueScreen` shows days overdue, amount overdue, balance, "how to pay", and "talk to us".
- **Gaps:**
  - No penalty or late-fee figure, because none exists in the backend, while the FAQ promises capped late charges. Align the product and the text. **Should**
  - No reminders before due date shown in settings (push / SMS / email toggles are a stub: "Notification choices will appear here soon" when the API returns 404; the endpoint exists in the backend, so check the 404 path). **Should**
  - Recovery-agent disclosure (UMRA 15.1(f)). **Must** (see §1.3)

### 3.15 Repaid → next loan → limit increase
- **Now:**
  - "Loan repaid / Borrow again" card.
  - `/credit/level` shows the ladder from `GET /v1/me/borrowing-limit`.
  - Promotion happens on on-time repayment (ADR 0007).
- **Gaps:**
  - No celebration or explanation that the limit went up ("Your limit is now X"), and no notification is guaranteed [**unverified**]. **Nice**
  - "Repaid" shows only for the newest repaid loan, after open applications. Fine.

### 3.16 Notifications inbox
- **Now:** `notifications_screen.dart` loads a paged list, marks items read, and opens a safe deep link (`deep_links.dart` rejects `//`, `..` and external schemes) ✔. FCM is registered after permission.
- **Gaps:** a push that arrives while the app is closed opens to the route? [**unverified**: depends on `push_messaging.dart` tap handling]. **Nice**

### 3.17 Help chat / support tickets
- **Now:**
  - Help tab = guided bot (`help_chat.dart`) that opens tickets.
  - `/support/history`, and `/support/tickets/:id` with 4 s/n polling, reply and close.
  - The FAQ is at `/profile/help`.
- **Gaps:**
  - No "Complaint" category. No 30-day resolution promise. No UMRA escalation route in the UI (UMRA 12(4)(e), 17). **Must**
  - Phone, WhatsApp and email are placeholders (`+256700000000`, `support@example.com`). **Must**
  - Two help entry points (the Help tab bot and Profile > Help FAQ) with overlapping content. **Nice**

### 3.18 Profile, settings, security
- **Now:**
  - Profile: avatar, account, credit level, payment methods, verify identity, settings, security, privacy, terms, log out, version.
  - Settings: notification preferences, marketing, data access and deletion requests, data-protection notice.
  - Security: change PIN, biometric.
- **Gaps:**
  - No "Correct my data" action, although the request list renders "Correction" and the notice promises it. **Should**
  - No "About LendWise / Licence" item (company name, UMRA licence, PDPO registration, address). **Must**
  - Profile cannot change the mobile-money payout number or the email. **Should**

### 3.19 Legal pages
- **Now:** `legal_screen.dart` renders 4 bundled Markdown files: privacy, terms, data protection, loan agreement.
- **Gaps:**
  - Every file starts with "**DRAFT — … Do not publish or show to borrowers until approved.**", and each has many `[TBC: …]` gaps (company name, UMRA licence, PDPO number, address, DPO, support contacts, bureaus). **Must**
  - Markdown links (`[Read the full Privacy Policy](privacy_policy.md)`) look underlined but cannot be tapped, because `inlineSpans` drops the URL. **Should**
  - The data-protection notice says "Profile > Privacy > My data requests [TBC: confirm path]". The real path is Profile > Account settings > Your data. **Should**

### 3.20 Payment methods
- **Now:** list, add and remove MoMo numbers (`/v1/me/payment-methods`). The disbursement number is fixed.
- **Gaps:** the "cards coming soon" contradiction (see §3.13). There is no ownership check on added numbers [**unverified**: check the server]. **Should**

### 3.21 My loans history and transactions
- **Now:** `/loans` has current and history tabs, filters, and stats. `/transactions` lists payouts and repayments, each linking to a receipt.
- **Gaps:**
  - No downloadable statement or agreement copy per loan. Borrowers cannot see the agreement they accepted. **Should**
  - Payout rows reuse the receipt screen with the same `pay_to` logic. Correct for payouts.

### 3.22 Referral
- **Now:** a code is entered at sign-up. `/invite` shares the code and shows `GET /v1/me/referrals` counts. Says "We will tell you as soon as rewards start".
- **Gaps:** there is no reward programme, so the screen advertises a benefit that does not exist. Under UMRA 21, avoid implying rewards. **Nice/Should**

---

## 4. Dead ends and wrong links (consolidated)

| # | Where | Problem | Priority |
|---|---|---|---|
| 1 | `offer_review_screen.dart` `_decline` | Decline makes no API call. The offer stays open and blocks new applications until it expires | Must |
| 2 | `phone_sign_in_screen.dart` consent line | "Terms of Service" and "Privacy Policy" cannot be tapped | Must |
| 3 | `loan_offer_screen.dart` "Read the loan agreement" | Opens the unpersonalised DRAFT template with `{{…}}` | Must |
| 4 | `repayment_screens.dart` receipt | "Paid from" uses `loan.pay_to`, not `payment.pay_from` / card | Must |
| 5 | `identity_submission_screen.dart` | Back always goes to Home and loses typed data. No step back. Cannot retake ID photos, even after a "could not read your photos" rejection | Must |
| 6 | `payment_methods_screen.dart` vs `repay_flow_screen.dart` | "Cards coming soon" vs card offered | Should |
| 7 | `help_screen.dart` FAQ | Promises capped late charges that do not exist in servicing | Should |
| 8 | `OverdueScreen` vs credit questions | "We never contact your family or friends" vs collecting family and reference contacts | Should |
| 9 | Card return page | No deep link back into the app | Should |
| 10 | `legal_screen.dart` Markdown | Links render but cannot be tapped. The data-rights path in the text is wrong | Should |
| 11 | `borrower_status.dart` | No rejected, default or profile-incomplete stages. Reason codes are never shown | Should |
| 12 | `welcome_screen.dart` | Location "check" is not enforced | Should |
| 13 | `settings_screen.dart` | Notification preferences fall back to "coming soon" on 404, but the endpoint exists | Nice (verify) |

---

## 5. Google Play checklist

| Item | Status |
|---|---|
| Financial features declaration | ✗ not done |
| Category Finance | ✗ not set (no listing) |
| Min ≥ 61 days repayment for all promoted products | ✗ day products of 7, 14 and 30 days are offered and preferred |
| Max APR (interest plus fees) in the listing and the app | ✗ not computed. Only nominal monthly × 12 |
| Representative total-cost example | ✗ |
| Privacy policy URL (public web) | ✗ no page. Text is DRAFT |
| Account deletion: in-app | ✔ (request-based) |
| Account deletion: web link | ✗ |
| Data safety form | ✗ |
| No READ/WRITE_EXTERNAL_STORAGE | ✗ present via `camera_android_camerax`. Remove with `tools:node="remove"` |
| No READ_CONTACTS | ✔ (system picker) |
| No ACCESS_FINE_LOCATION | ✔ (coarse only). Coarse still needs a justification in the form |
| No READ_SMS / call logs | ✔ |
| RECORD_AUDIO | ⚠ merged in, not used. Remove |
| Release build uses real SMS only | ✔ (`fakeSmsEnabled` excluded in release) |
| Country targeting only Uganda | ✗ not configured (no listing) |

---

## 6. Top 20 fixes (ranked)

1. **Remove or lengthen day products to ≥ 61 days, or do not ship them on Play.** Stop `loan_amount_screen.dart` preferring `term_unit == 'day'`. Revisit ADR 0007 against the Play rule (needs an ADR, per AGENTS.md). — Must
2. **Strip prohibited permissions from the release manifest.** Remove READ/WRITE_EXTERNAL_STORAGE and RECORD_AUDIO with `tools:node="remove"`, then check the merged release manifest. — Must
3. **Fill in the legal identity and approve the legal texts.** Company name, UMRA licence, PDPO number, address, DPO, real support contacts. Remove the DRAFT banners only after counsel signs off. — Must
4. **Add a licence/About screen and a footer line** ("Regulated by UMRA, licence …, address …") on onboarding, offer and Profile (UMRA 11(2), 19.1(d)(e)). — Must
5. **Publish privacy policy, terms and a data-deletion request page on `apps/website`**, then fill in the Play Data safety, deletion and declaration forms. — Must
6. **Compute and show APR (interest plus fees) and total cost of credit** in the quote API, pre-agreement, offer review and store listing. Show the interest basis (flat or reducing). — Must
7. **Personalised loan agreement.** Render the accepted quote into the agreement (server-side or in the app). Link it from the pre-agreement, offer review and loan details, and keep a copy per loan. — Must
8. **Real decline:** add `POST /v1/loan-applications/{id}/offer/decline` (domain plus ADR), call it from `_decline`, and refresh Home. — Must
9. **Separate, unticked consent boxes** with the approved texts and tappable links. Make the sign-in Terms/Privacy links tappable (`TapGestureRecognizer`). — Must
10. **Reference contacts:** either collect at most 2 with electronic confirmation from each contact (UMRA 20(3)), or drop them. Align the "never contact family" wording. — Must
11. **Recovery agents disclosure** at loan grant and SMS/email before contact (UMRA 15.1(f)(g)). Put it in the agreement and on the offer screen. — Must
12. **Complaints:** a "Complaint" ticket category, a 30-day promise, the UMRA escalation route in Help and the agreement, and real contact numbers. — Must
13. **KYC navigation:** step-back between steps, keep typed fields (in local storage or save as you go), allow retaking ID front, back and selfie, and send "Fix details" to the step that failed (use identity reason codes). — Must
14. **Receipt fix:** show `payment.pay_from` / card from `PaymentView`. — Must
15. **Rejection UX:** show `decision.reason_codes` in plain words with a "you can apply again on …" date. Add a rejected stage on Home. — Should
16. **Penalty/late-charge alignment:** either implement capped default interest (≤ ½ initial interest, total ≤ principal under UMRA 14), or remove the FAQ claim. Show it on the overdue and offer screens. — Should
17. **Acceptance step-up:** require the PIN or biometric to accept an offer. Store the agreement version and quote hash. — Should
18. **Repayment reach:** publish MTN and Airtel USSD/merchant codes in the app. Add a deep link back from card checkout. Remove "cards coming soon". — Should
19. **Credit questions:** save drafts, cut or make optional the non-credit questions, add a "finish your profile" Home stage, and check the mobile-money name matches before payout. — Should
20. **Instalment schedule and statements:** list every instalment on the plan and offer for monthly products, give a downloadable statement per loan, and add a "Correct my data" request. — Should

---

## 7. Not verified / open questions
- Exact Data Protection and Privacy Act consent and registration clauses (secondary sources only).
- Gazette text of Legal Notice No. 21 of 2024, and whether fees count toward the 2.8% cap.
- Whether the backend enforces NIN on PIN reset after KYC, and PIN attempt lockout.
- Whether identity review includes a face match against the ID or NIRA photo (ADR 0011).
- Whether an application can be made with the credit profile incomplete, and whether staff see that.
- Push-tap routing when the app is cold-started.
- Competitor flow details beyond Fido's own page and third-party listing mirrors.
