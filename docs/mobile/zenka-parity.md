# Mobile app: Zenka and Fido parity review

Reviewed 2026-11-11 from the reference screenshots the product owner shared
(about 60 screens of the Zenka and Fido Android apps). The references show
flows and layout ideas only. LendWise uses its own green and white design,
its own wording and its own assets; nothing is copied.

Status key:

- **Have**: LendWise already had it before WS2.
- **Built (WS2)**: added in workstream WS2.
- **Not planned**: deliberately left out, with the reason.
- **Later**: fits the product but needs a backend capability that does not exist yet.

## Onboarding and identity

| Seen in reference | LendWise | Notes |
| --- | --- | --- |
| Splash with logo, "service unavailable / retry" | Have | `SplashScreen` |
| Phone sign-in with SMS code, OTP auto-read | Have | `PhoneSignInScreen` (Firebase phone auth, fake SMS in dev) |
| PIN creation ("secure your account") | Have | Part of phone sign-in |
| Registration step counter (step 3 of 6) | Have | Progress line in KYC flow |
| Place of birth as PIN recovery question | Not planned | We recover with the National ID number instead |
| Affiliate/promo code step | Have | Referral code on sign-up (`/invite`, `referral_code`) |
| Consents step (terms, marketing opt-in) | Have | Marketing opt-in at sign-up; legal pages now real documents |
| Data-processing table (purpose / data / lawful basis) | Built (WS2) | Lives in the Data protection legal document (`/legal/data-protection`) |
| Location permission explainer | Have | KYC address step |
| Permissions bundle (SMS, contacts, calendar, phone, device) | Not planned | We do not read SMS, contacts or calendar; collecting them is not needed for our credit decisions |
| "Are you sure?" when refusing permissions | Not planned | Same reason |
| Regulator logos ("approved and licensed by") | Later | Needs approved licence wording; no logos copied |
| ID front/back upload, camera/photos/files chooser | Have | `IdentitySubmissionScreen` |
| ID upload tips with example card | Have | Our own illustration and tips |
| National ID details entry (NIN, card number) | Have | |
| Personal details (names, date of birth, gender) | Have | |
| Home address with district / county / sub-county pickers | Have | `uganda_districts.dart` |
| Selfie tips, live face scan ring, "look straight ahead" | Have | `FaceCaptureScreen` |
| "Try again / we couldn't verify you" with tips | Have | Selfie quality checks |
| "Sorry, we couldn't verify you" + Fix details | Built (WS2) | Home status card "Fix your details" stage |
| Waiting until documents / registration verified | Have + Built (WS2) | Waiting page, and Home status card "We are checking your ID" |
| Credit questions (residence, dependants, job, industry, pay frequency, income, education, house owner, borrowed before, other income, email, how did you hear) | Have | `CreditQuestionsScreen` |
| Family / reference contact with contact picker | Have | `flutter_native_contact_picker` |
| "Setting up your account, smart tip" spinner | Have | Waiting page |

## Borrowing

| Seen in reference | LendWise | Notes |
| --- | --- | --- |
| Home "Borrow money fast / Start now" card | Have | |
| "Why choose us" horizontal cards | Have | Our own three reasons |
| Home card that changes with the borrower's stage | Built (WS2) | `BorrowerStatusCard`: setup, ID review, fix details, ready, in review, offer ready, money on the way, payout failed, active, overdue, repaid |
| Credit tab "Apply for credit" hero with coins | Have | |
| First offer sheet ("Your first offer is UGX ...") | Have | |
| Credit-usage confirmation sheet | Have | |
| Amount entry with keypad / slider and days slider | Have | `LoanAmountScreen` |
| "Please wait while we create an offer" | Have | |
| Repayment plan (date, amount, interest, fees, total) | Have | `LoanOfferScreen` before applying |
| Offer review after approval | Built (WS2) | Full screen `/applications/:id` with fees, interest, plan, expiry countdown, confirmation text, accept/decline |
| Direct-debit consent checkbox | Not planned | We collect with a Mobile Money prompt per payment, not standing debit |
| My applications list | Have, restyled (WS2) | Cards, status chips, empty state |
| "Want more money? Upload MTN/Airtel statement" | Later | Needs a statement-upload and scoring capability in the backend |
| Credit score / level and how to grow it ("Fido Score", "Get higher amounts") | Built (WS2) | `/credit/level` from `GET /v1/me/borrowing-limit` |

## Repaying and loans

| Seen in reference | LendWise | Notes |
| --- | --- | --- |
| Active loan card with amount due and Repay | Have | `ActiveLoanCard` |
| Repayment table (instalment, amount, due date) | Have | `LoanDetailsScreen` |
| Repay flow: approve on phone, wait, result | Built (WS2) | `/loans/:id/repay/waiting` polls every 3 s for up to 2 min |
| Payment receipt | Built (WS2) | `/loans/:id/receipt/:paymentId`, share-friendly |
| Payment failed with retry | Built (WS2) | Failure state on the waiting screen |
| Loan history (current and past) | Built (WS2) | `/loans` |
| Transactions (payouts and repayments) | Built (WS2) | `/transactions` |
| Overdue warning | Built (WS2) | Red banner plus `/loans/:id/overdue` explainer, respectful wording |
| Payout failed help | Built (WS2) | `/loans/:id/payout-help` with contact actions |
| Payment methods page | Not planned | Repayment always uses the borrower's registered Mobile Money number |

## Account, menu and support

| Seen in reference | LendWise | Notes |
| --- | --- | --- |
| Bottom tabs Home / Credit / Menu / Profile | Have | |
| Menu with shortcuts, "Get higher amounts", "You & us" | Have, completed (WS2) | Credit, My loans, Transactions, Applications, Credit level, Notifications, Invite, Help, Legal |
| Menu coach-mark overlay | Not planned | Low value for the first release |
| Profile: photo, name, phone, ID number | Have | |
| Account settings | Have, extended (WS2) | Notification preferences, marketing, request my data, delete my account, app version |
| Login & security (PIN change, biometrics) | Have | |
| Help centre FAQs | Have, extended (WS2) | Expandable FAQs plus call, WhatsApp and email buttons from `support_contacts.dart` |
| "Send us a message" ticket form with categories and screenshot | Later | Needs a support-ticket API |
| Live chat with opening hours | Later | Opening hours shown; chat itself needs a provider |
| Rate us | Built (WS2) | Opens the Play Store listing from a config constant |
| Privacy policy / Terms | Built (WS2) | Markdown documents rendered in-app at `/legal/*` |
| App version | Have | Profile and Settings |
| Invite friends with reward steps | Have | `/invite` |
| Push notifications (promos, reminders) | Built (WS2) | Firebase Cloud Messaging, local notifications in the foreground, inbox at `/notifications` |
| Notification inbox | Built (WS2) | Grouped by day, unread dot, mark all read |
| Promo banner "Want more money?" | Have (as level link) | Home links to Credit level instead of an upload upsell |

## Remaining gaps

- Support tickets and live chat need backend endpoints.
- Statement upload for higher limits needs a scoring capability.
- Regulator and licence wording needs compliance approval.
