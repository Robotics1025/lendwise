// MVP API contract shared by the website and portals. Mirrors backend responses exactly.
// Source of truth: docs/api/mvp-contract.md. Changing a field is a breaking change for every app.

export type Money = string; // decimal string, UGX
export interface Instalment { number: number; due_date: string; principal: Money; interest: Money; amount: Money }
export interface Quote { product_id: string; product_version: number; currency: "UGX"; principal: Money;
  amount_received: Money; fees: { name: string; amount: Money }[]; total_interest: Money;
  total_repayable: Money; total_cost_of_credit: Money; term: number; term_unit: TermUnit; monthly_interest_rate: string;
  annual_interest_rate: string; interest_basis: "reducing" | "flat"; first_due_date: string;
  instalments: Instalment[]; quoted_at: string }
export interface PublishedProduct { product_id: string; version: number; currency: "UGX"; min_amount: Money;
  max_amount: Money; term_unit: TermUnit; /** Ascending. */ allowed_terms: number[]; repayment_style: RepaymentStyle;
  monthly_interest_rate: string;
  annual_interest_rate: string; interest_basis: "reducing" | "flat"; fees: { name: string; kind: "fixed" | "percentage"; value: string }[]; published_at: string }
export type ApplicationStatus = "submitted" | "in_review" | "approved" | "offer_accepted" | "rejected" | "offer_expired";
export interface ApplicantProfile { nin: string; date_of_birth: string; mobile_money_number: string;
  income_source: "salary" | "business" | "farming" | "casual" | "remittances" | "pension" | "other" | "salaried"; monthly_income: Money;
  existing_loans: Money; purpose: string; weekly_affordable_repayment: Money }
export interface Offer { quote: Quote; issued_at: string; expires_at: string; accepted_at: string | null;
  confirmation_text_required: string }
export interface DecisionView { outcome: "approve" | "reject"; reason_codes: string[]; decided_at: string;
  actor_id?: string; note?: string } // actor_id/note: staff responses only
export interface ApplicationView { id: string; borrower_id: string; product_id: string; product_version: number;
  amount: Money; currency: "UGX"; term: number; term_unit: TermUnit; status: ApplicationStatus; submitted_at: string;
  sla_due_at: string; assignee_id: string | null; applicant: ApplicantProfile | null; // null for borrower list items
  decision: DecisionView | null; offer: Offer | null }
export interface Page<T> { items: T[]; next_cursor: string | null }
export interface ReasonCode { code: string; label: string; borrower_text: string; outcome: "approve" | "reject" }
export interface ActivityItem { event_type: string; occurred_at: string; actor_id: string | null; summary: string }
/** `GET /v1/me/referrals`: friends who signed up with the borrower's invite code. Tracking only. */
export interface Referral { /** Masked, such as 0772•••456. */ phone: string; joined_at: string; stage: "signed_up" | "verified"; }
export interface Referrals { invite_code: string | null; signed_up: number; verified: number; friends: Referral[]; }

export interface Me { id: string; roles: Role[]; email: string | null; /** The number a borrower signs in with. */ phone_number: string | null; email_verified: boolean; display_name: string | null;
  mobile_money_number: string | null; onboarding_completed: boolean; identity_status: IdentityStatus;
  /** null before onboarding, and for accounts onboarded before profiles existed (send them back to onboarding). */
  profile: BorrowerProfile | null;
  /** The borrower's chosen profile photo version (ADR 0021); null when there is none. */
  avatar_version: number | null }
/** `PUT /v1/me/avatar`: what was stored (a 512x512 JPEG). */
export interface AvatarUpload { version: number; updated_at: string; width: number; height: number }
export type EmploymentStatus = "employed" | "self_employed" | "student" | "unemployed" | "other";
export type IncomeSource = "salary" | "business" | "farming" | "remittances" | "pension" | "other";
/** Self-declared at onboarding (ADR 0008). Text is whitespace-collapsed by the server. */
export interface BorrowerProfile { nationality: string; district: string;
  /** Village, parish or area. */
  address: string; employment_status: EmploymentStatus | null; occupation: string | null; gender?: "male" | "female" | null;
  /** Blank is stored as null. */
  employer: string | null; income_source: IncomeSource | null;
  /** Decimal string of whole UGX, e.g. "1200000"; 0 to 1,000,000,000. */
  monthly_income: string   /** Home map pin from the phone (WGS 84), inside Uganda; both or neither. */
  home_latitude?: number | null; home_longitude?: number | null }
export type Role = "borrower" | "loan_officer" | "credit_manager" | "product_manager" | "product_approver" | "operations" | "auditor" | "admin";
export interface OriginationMetrics { open_applications: number; sla_breaches: number;
  approval_rate_30d: string | null; median_hours_to_decision_30d: string | null;
  p90_hours_to_decision_30d: string | null; submitted_per_day: { date: string; count: number }[] }
export interface ApiError { error: string; detail: string }
/** POST /v1/loan-quotes body. `term_not_allowed` (422) when `term` is not in the product's `allowed_terms`. */
export interface QuoteRequest { product_id: string; product_version: number; amount: Money; term: number; term_unit: TermUnit }
/** POST /v1/loan-applications body. `amount_above_limit` (422, with `limit`) and `borrowing_frozen` (403). */
export interface SubmitApplicationRequest { product_id: string; product_version: number; amount: Money; currency: "UGX";
  term: number; term_unit: TermUnit; applicant: ApplicantDetails }
/** `422 {error: "amount_above_limit", detail, limit}` from POST /v1/loan-applications. */
export interface AmountAboveLimitError extends ApiError { error: "amount_above_limit"; limit: Money }
/** `422 {error: "rate_above_cap", detail, cap}` from product publication. */
export interface RateAboveCapError extends ApiError { error: "rate_above_cap"; cap: string }

// Accounts and sign-in (docs/api/mvp-contract.md, "Accounts and sign-in").
export interface SignupRequest { email: string; password: string }
export interface LoginRequest { email: string; password: string }
export interface GoogleSignInRequest { id_token: string }
export interface VerifyEmailRequest { token: string }
/** Returned by verify-email, login and google. `token` is forwarded by portals as a bearer token
 *  and stored only in an httpOnly cookie; never exposed to browser JavaScript. */
export interface Session { token: string; expires_at: string; me: Me }
export interface PhoneVerification { phone_number: string | null; verified_at: string | null }
// Password recovery (docs/api/mvp-contract.md, "Password recovery").
/** POST /v1/auth/forgot-password body → always `202 {status: "reset_code_sent"}`. */
export interface ForgotPasswordRequest { email: string }
/** POST /v1/auth/verify-reset-code body; `code` is exactly 6 digits. */
export interface VerifyResetCodeRequest { email: string; code: string }
/** Returned by verify-reset-code: a single-use token valid for 15 minutes. */
export interface ResetCodeView { reset_token: string; expires_at: string }
/** POST /v1/auth/reset-password body → `200 Session`; every older session is revoked. */
export interface ResetPasswordRequest { reset_token: string; password: string }
export interface OnboardingConsents { privacy_notice: true; credit_reference_check: true;
  accurate_information: true; identity_verification: true; marketing: boolean }
export type ConsentKind = keyof OnboardingConsents;
export interface OnboardingRequest { full_name: string; mobile_money_number: string;
  consents: OnboardingConsents; profile: BorrowerProfile }

// Identity verification (docs/api/mvp-contract.md, "Identity verification"; ADR 0006).
export type IdentityStatus = "not_started" | "in_progress" | "pending" | "verified" | "rejected";
/** `profile_photo` and `income_proof` are optional; only `income_proof` may be a PDF. */
export type IdentityDocumentKind = "id_front" | "id_back" | "selfie" | "profile_photo" | "income_proof";
export type IdentityDocumentContentType = "image/jpeg" | "application/pdf";
export interface IdentityDocumentRef { kind: IdentityDocumentKind; uploaded_at: string;
  content_type: IdentityDocumentContentType }
export interface IdentityDetailsRequest { nin: string; card_number: string; date_of_birth: string }
export interface IdentityView { status: IdentityStatus; nin_masked: string | null; card_number_masked: string | null;
  date_of_birth: string | null; documents: IdentityDocumentRef[];
  selfie_required: boolean; submitted_at: string | null; decided_at: string | null;
  /** Borrower-facing wording of the rejection reason; never the officer's note. */
  rejection_reason: string | null }
export interface IdentityReview { account_id: string; status: IdentityStatus; full_name: string | null; email: string | null;
  mobile_money_number: string | null; nin: string | null; card_number: string | null; date_of_birth: string | null;
  documents: IdentityDocumentRef[]; submitted_at: string | null;
  decided_at: string | null; decided_by: string | null; reason_code: string | null; note: string | null }
export interface IdentityDecisionRequest { outcome: "verify" | "reject"; reason_code: string; note: string }
/** What the borrower types when applying; NIN, date of birth and MoMo number come from their account. */
export type ApplicantDetails = Omit<ApplicantProfile, "nin" | "date_of_birth" | "mobile_money_number">;

// Staff accounts and admin sign-in (docs/api/mvp-contract.md, "Staff accounts and admin sign-in").
export type StaffRole = Exclude<Role, "borrower">;
export interface StaffMember { id: string; email: string; full_name: string; roles: StaffRole[]; active: boolean;
  invited_at: string; activated_at: string | null; last_sign_in_at: string | null }
export interface CreateStaffRequest { email: string; full_name: string; roles: StaffRole[] }
export interface UpdateStaffRequest { roles?: StaffRole[]; active?: boolean }
export interface SetPasswordRequest { token: string; password: string }

// Borrowing limits and short-term products (docs/api/mvp-contract.md; ADR 0007).
// `term_months` was replaced everywhere by `term` + `term_unit` (breaking change, see contract).
export type TermUnit = "day" | "month";
/** `weekly_instalments`: day products paid every 7 days (ADR 0027). */
export type RepaymentStyle = "single" | "weekly_instalments" | "monthly_instalments";
/** One level: its limit and the price of loans taken at it (ADR 0032). Prices are percent strings;
 * null only on versions saved before prices moved onto levels. */
export interface LimitLevel { level: number; limit: Money; monthly_interest_rate?: string | null; fee_percent?: string | null;
  /** Percent of a missed weekly payment, charged once when it is missed (ADR 0033). */
  late_fee_percent?: string | null }
export interface BorrowingLimit { borrower_id: string; currency: "UGX"; limit: Money; level: number | null;
  status: "active" | "frozen"; source: "policy" | "manual"; levels: LimitLevel[]; next_limit: Money | null;
  /** Borrower-facing sentence, e.g. "Repay on time to unlock UGX 400,000". */
  how_to_increase: string | null; updated_at: string }
export interface LimitChange { at: string; from_limit: Money; to_limit: Money;
  cause: "policy_start" | "promotion" | "hold" | "demotion" | "manual" | "policy_change"; actor_id: string | null; reason: string | null }
export interface LimitPolicyTerms { levels: LimitLevel[]; start_level: number; default_after_days: number; min_amount?: Money | null }
/** GET /v1/borrowers/{id}/borrowing-limit (staff). */
export interface BorrowerLimitView extends BorrowingLimit { history: LimitChange[] }
export interface LimitAdjustmentRequest { limit: Money; reason: string }
export interface LimitPolicyView extends LimitPolicyTerms { version: number; status: "draft" | "published" | "retired";
  author_id: string; approver_id: string | null; created_at: string; published_at: string | null }

/** Servicing (ADR 0010). Amounts are decimal strings in `currency`. */
export type LoanStatus = "awaiting_payout" | "payout_failed" | "active" | "repaid";
export type PaymentStatus = "held" | "pending" | "succeeded" | "failed" | "unknown";
export interface LoanInstalment { number: number; due_date: string; amount: string; status: "paid" | "due" | "overdue"; }
export interface LoanPayment { id: string; kind: "payout" | "repayment"; amount: string; status: PaymentStatus; created_at: string; updated_at: string; }
export interface Loan {
  id: string; borrower_id: string; product_id: string; status: LoanStatus; currency: string;
  principal: string; amount_received: string; fees: string; total_interest: string; total_repayable: string;
  paid: string; balance: string; payout_status: PaymentStatus; pay_to: string;
  next_due_date: string | null; next_due_amount: string | null; amount_overdue: string; days_overdue: number;
  accepted_at: string; activated_at: string | null; closed_at: string | null;
  instalments: LoanInstalment[]; payments: LoanPayment[];
}

/** Staff reads of the loan book (servicing). Mobile money numbers (`pay_to`, `msisdn`) show only
 * their last three digits (`**********456`) unless the reader has the `operations` role. */
export interface OffsetPage<T> { items: T[]; next_offset: number | null }
export type PaymentKind = "payout" | "repayment";
/** GET /v1/payments item: one payment attempt with its loan. */
export interface StaffPayment { id: string; loan_id: string; borrower_id: string; kind: PaymentKind; amount: string;
  currency: string; status: PaymentStatus; msisdn: string; created_at: string; updated_at: string }
export interface JournalLine { account: string; debit: string; credit: string }
export interface JournalEntry { id: string; posted_at: string; memo: string; currency: string; lines: JournalLine[] }
/** GET /v1/loans/{id} (staff). */
export interface LoanDetail { loan: Loan; payments: StaffPayment[]; journal: JournalEntry[] }
export type OverdueBucket = "1-7" | "8-30" | "31+";
/** GET /v1/collections item: an active loan with money overdue. */
export interface CollectionItem { loan_id: string; borrower_id: string; currency: string; days_overdue: number;
  bucket: OverdueBucket; amount_overdue: string; balance: string; next_due_date: string | null;
  next_due_amount: string | null; pay_to: string }
export interface PortfolioBucket { bucket: OverdueBucket; count: number; amount: string }
export interface PortfolioFigures { currency: string; disbursed_total: string; outstanding_balance: string;
  repaid_total: string; overdue_amount: string; overdue_count: number; buckets: PortfolioBucket[] }
/** GET /v1/portfolio. */
export interface Portfolio { as_of: string; loan_count: number; loans_by_status: Record<LoanStatus, number>;
  currencies: PortfolioFigures[] }

/** Staff reads of borrowers (identity). NINs show their last four characters to every role; phone
 * numbers their last three digits unless the reader has the `operations` role. */
export interface CustomerSummary { id: string; full_name: string | null; phone: string | null;
  identity_status: IdentityStatus; created_at: string }
export interface AuditLogEntry { id: string; occurred_at: string; actor_id: string; action: string; account_id: string;
  detail: Record<string, string> }
export interface CustomerProfile { nationality: string; district: string; address: string; gender: string | null;
  employment_status: string | null; occupation: string | null; employer: string | null; income_source: string | null;
  monthly_income: string | null }
export interface CustomerIdentity { status: IdentityStatus; nin_masked: string | null; card_number_masked: string | null;
  submitted_at: string | null; decided_at: string | null; decided_by: string | null; reason_code: string | null }
export interface CustomerConsent { kind: ConsentKind; granted: boolean; recorded_at: string; notice_version: string }
export interface ReferredFriend { id: string; phone: string; joined_at: string }
/** GET /v1/customers/{id}: Customer 360. */
export interface Customer { id: string; full_name: string | null; email: string | null; sign_in_phone: string | null;
  mobile_money_number: string | null; active: boolean; created_at: string; last_sign_in_at: string | null;
  onboarding_completed_at: string | null; profile: CustomerProfile | null; identity: CustomerIdentity;
  /** `identity.*` audit entries, newest first. */ identity_history: AuditLogEntry[];
  consents: CustomerConsent[]; marketing_opt_in: boolean; referral_code_used: string | null;
  /** Borrowers who signed up with this borrower's invite code. */ referred: ReferredFriend[];
  /** Profile photo chosen by the borrower, not ID evidence (ADR 0021); null when none. Image at `/v1/customers/{id}/avatar`. */
  avatar_version: number | null }

export type NotificationKind =
  | "identity_verified" | "identity_rejected" | "application_received" | "loan_approved"
  | "application_rejected" | "offer_expiring" | "money_sent" | "payout_failed"
  | "repayment_due_3d" | "repayment_due_today" | "repayment_overdue" | "repayment_received"
  | "loan_repaid" | "limit_increased" | "referral_joined" | "support_reply";
export interface NotificationData { route: string; kind: NotificationKind; loan_id?: string; application_id?: string; ticket_id?: string; [key: string]: string | undefined; }
export interface Notification {
  id: string; kind: NotificationKind; title: string; body: string; data: NotificationData;
  created_at: string; read_at: string | null;
}
export interface NotificationPage { items: Notification[]; next_cursor: string | null; unread_count: number; }
export type DevicePlatform = "android" | "ios" | "web";
export interface RegisterDeviceRequest { token: string; platform: DevicePlatform; }
export interface NotificationPreferences { push: boolean; sms: boolean; email: boolean; marketing: boolean; }
export type NotificationChannel = "push" | "sms" | "email";
export type DeliveryStatus = "sending" | "sent" | "failed" | "skipped";
export interface NotificationDelivery {
  borrower_id: string; kind: NotificationKind; channel: NotificationChannel; status: DeliveryStatus;
  detail: string; sent_at: string;
}
export interface NotificationDeliveryPage { items: NotificationDelivery[]; next_cursor: string | null; }

/** Data-rights requests (ADR 0012, DPPA 2019). Answered within 30 days (`due_at`). */
export type DataRequestKind = "access" | "deletion" | "correction" | "withdraw_consent";
export type DataRequestStatus = "received" | "completed" | "refused";
/** POST /v1/me/data-requests body → 201 DataRequest; 409 `data_request_open` (with `request_id`) while one of that kind is open. */
export interface DataRequestCreate { kind: DataRequestKind; details?: string }
export interface DataRequest {
  id: string; kind: DataRequestKind; status: DataRequestStatus; details: string | null;
  created_at: string; due_at: string; decided_at: string | null; note: string | null;
  /** Set for `deletion` only: loan records are kept for the legal retention period. */
  retention_notice: string | null;
}
/** `409 {error: "data_request_open", detail, request_id}` from POST /v1/me/data-requests. */
export interface DataRequestOpenError { error: "data_request_open"; detail: string; request_id: string }
/** GET /v1/data-requests (admin, operations, auditor). */
export interface StaffDataRequest extends DataRequest { borrower_id: string; decided_by: string | null; overdue: boolean }
/** POST /v1/data-requests/{id}/decision body (admin, operations). `note` (1–1000 chars) is shown to the borrower. */
export interface DataRequestDecision { outcome: "completed" | "refused"; note: string }

/** Support tickets (ADR 0016). The app polls for new messages for now. */
export type SupportCategory = "loan" | "repayment" | "payout" | "account" | "id_check" | "other";
export type SupportTicketStatus = "open" | "answered" | "closed";
export type SupportAuthor = "borrower" | "staff" | "system";
/** POST /v1/me/support/tickets body (subject 3–80, message 1–2000, trimmed) → 201 SupportTicket.
 * 409 `support_ticket_limit` with three tickets not closed. */
export interface SupportTicketCreate { category: SupportCategory; subject: string; message: string }
export interface SupportLastMessage { author: SupportAuthor; /** First 120 characters. */ body: string; created_at: string }
export interface SupportMessage {
  id: string; author: SupportAuthor; author_name: string | null; body: string; created_at: string;
}
export interface SupportTicket {
  id: string; /** "LW-" and six uppercase letters or digits. */ reference: string;
  category: SupportCategory; subject: string; status: SupportTicketStatus;
  created_at: string; updated_at: string; last_message: SupportLastMessage | null;
  /** Staff messages the borrower has not read. */ unread_count: number;
}
/** GET /v1/me/support/tickets/{id}: messages oldest first. Reading marks staff messages read. */
export interface SupportTicketDetail extends SupportTicket { messages: SupportMessage[] }
export interface SupportTicketList { items: SupportTicket[] }
/** POST /v1/me/support/tickets/{id}/messages and POST /v1/support/tickets/{id}/messages body.
 * 409 `support_ticket_closed` on a closed ticket. */
export interface SupportMessageCreate { body: string }
/** GET /v1/support/tickets (operations, loan officer, credit manager, admin, auditor). */
export interface StaffSupportTicket extends SupportTicket {
  borrower_id: string; /** Borrower messages staff have not read. */ staff_unread_count: number;
}
export interface StaffSupportTicketDetail extends StaffSupportTicket { messages: SupportMessage[] }
export interface StaffSupportTicketPage { items: StaffSupportTicket[]; next_cursor: string | null }
/** POST /v1/support/tickets/{id}/status body (not auditors). */
export interface SupportStatusChange { status: SupportTicketStatus }
