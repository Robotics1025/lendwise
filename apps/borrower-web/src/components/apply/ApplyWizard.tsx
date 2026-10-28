"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";

import type { BorrowingLimit, PublishedProduct } from "@/lib/api-types";
import { getBorrowingLimit, getPublishedProducts, submitApplication } from "@/lib/client-api";
import { formatTerm, formatTermRange } from "@/lib/format";
import {
  createIdempotencyKeyStore,
  shouldKeepKeyAfterFailure,
  type IdempotencyKeyStore,
  type KeyGenerator,
} from "@/lib/idempotency";
import { decimalStringToBigInt, groupDigits, parseAmountInput } from "@/lib/money";
import { useQuote } from "@/lib/use-quote";
import {
  ABOUT_FIELDS,
  EMPTY_ABOUT,
  INCOME_SOURCES,
  OTHER_PURPOSE,
  PURPOSES,
  PURPOSE_MAX,
  amountChips,
  buildSubmitBody,
  formatUGX,
  limitCaps,
  productBounds,
  productLabel,
  sliderStep,
  termOptions,
  validateAbout,
  validateLoan,
  type AboutErrors,
  type AboutField,
  type AboutInput,
  type LoanErrors,
} from "@/lib/validation";

import { Icon, type IconName } from "../Icon";
import { ApplyFrameContext } from "./ApplyFrame";
import { ChoiceGroup, FieldError, MoneyField, WhyWeAsk } from "./fields";
import { QuoteSummary, quoteAnnouncement } from "./QuoteSummary";

export type WizardStep = 1 | 2 | 3;
export const STEP_TITLES: Record<WizardStep, string> = { 1: "Your loan", 2: "About you", 3: "Review and submit" };

const INCOME_ICONS: Record<string, IconName> = {
  salaried: "briefcase",
  business: "store",
  farming: "sprout",
  casual: "hammer",
  other: "ellipsis",
};

type Products =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; items: PublishedProduct[] };

type LimitState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  /** `none`: no limit on record yet (404); the product's own range applies and the backend decides. */
  | { kind: "none" }
  /** 503 limit_policy_missing: limits aren't set up, so applications are refused for now. */
  | { kind: "not_set_up" }
  | { kind: "loaded"; limit: BorrowingLimit };

interface SubmitFailure {
  message: string;
  retryable: boolean;
  needsSignIn: boolean;
  needsIdentity: boolean;
  /** 403 borrowing_frozen: point to Support. */
  needsSupport?: boolean;
  /** 422 amount_above_limit / term_not_allowed: the fix is on step 1. */
  editLoan?: boolean;
}

/** "Quick loan: 7–30 days, one payment, 2.5% a month" — every figure is the product's published value. */
export function productHint(p: PublishedProduct): string {
  const repay = p.repayment_style === "single" ? "one payment" : "monthly payments";
  return `${formatUGX(p.min_amount)} to ${formatUGX(p.max_amount)} · ${formatTermRange(p.allowed_terms, p.term_unit)}, ${repay} · ${p.monthly_interest_rate}% a month`;
}

const productKey = (p: PublishedProduct) => `${p.product_id}@${p.version}`;

function readStep(): WizardStep {
  if (typeof window === "undefined") return 1;
  const raw = new URLSearchParams(window.location.search).get("step");
  return raw === "2" ? 2 : raw === "3" ? 3 : 1;
}

/**
 * Three-step application: the loan (with a live server quote), about you, then review and submit.
 * The step is kept in `?step=` so the browser's back button moves between steps; the answers live
 * in this component, so going back and forth keeps them. Submission is idempotent (one key per
 * payload, reused on retry) and guarded against double submits.
 */
export function ApplyWizard({ generateKey }: { generateKey?: KeyGenerator }) {
  const router = useRouter();
  const ids = useId();
  const frame = useContext(ApplyFrameContext);
  const overlay = frame !== null;

  const [products, setProducts] = useState<Products>({ kind: "loading" });
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [term, setTerm] = useState<number | null>(null);
  const [limitState, setLimitState] = useState<LimitState>({ kind: "loading" });
  /** The limit the backend reported with a 422 amount_above_limit; newer than limitState. */
  const [limitOverride, setLimitOverride] = useState<string | null>(null);
  const [loanErrors, setLoanErrors] = useState<LoanErrors>({});
  const [about, setAbout] = useState<AboutInput>(EMPTY_ABOUT);
  const [aboutErrors, setAboutErrors] = useState<AboutErrors>({});
  const [confirmed, setConfirmed] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [step, setStep] = useState<WizardStep>(1);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);

  const keyStoreRef = useRef<IdempotencyKeyStore | null>(null);
  if (keyStoreRef.current === null) keyStoreRef.current = createIdempotencyKeyStore(generateKey);
  const inFlightRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const productRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const termRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLInputElement>(null);
  const aboutRefs = useRef<Partial<Record<AboutField, HTMLInputElement | null>>>({});

  const loadProducts = useCallback(async () => {
    setProducts({ kind: "loading" });
    const result = await getPublishedProducts();
    if (!result.ok) {
      setProducts({ kind: "error", message: result.message });
      return;
    }
    const items = Array.isArray(result.data) ? result.data : [];
    setProducts({ kind: "loaded", items });
    setSelectedKey((current) => {
      if (current && items.some((p) => productKey(p) === current)) return current;
      return items.length === 1 ? productKey(items[0]!) : null;
    });
  }, []);

  const loadLimit = useCallback(async () => {
    setLimitState({ kind: "loading" });
    const result = await getBorrowingLimit();
    if (result.ok) setLimitState({ kind: "loaded", limit: result.data });
    else if (result.status === 404) setLimitState({ kind: "none" });
    else if (result.code === "limit_policy_missing") setLimitState({ kind: "not_set_up" });
    else setLimitState({ kind: "error", message: result.message });
  }, []);

  useEffect(() => {
    void loadProducts();
    void loadLimit();
  }, [loadProducts, loadLimit]);

  const frozen = limitState.kind === "loaded" && limitState.limit.status === "frozen";
  const limitAmount: string | null =
    limitOverride ?? (limitState.kind === "loaded" ? limitState.limit.limit : null);
  const limit = limitAmount === null ? null : decimalStringToBigInt(limitAmount);

  const product =
    products.kind === "loaded" ? (products.items.find((p) => productKey(p) === selectedKey) ?? null) : null;

  // --- Step in the URL --------------------------------------------------------------------
  // Answers are not in the URL, so a fresh load always starts at step 1.
  useEffect(() => {
    if (readStep() !== 1) {
      const url = new URL(window.location.href);
      url.searchParams.delete("step");
      window.history.replaceState(window.history.state, "", url);
    }
  }, []);

  const loan = product ? validateLoan({ amount, term }, product, limit) : null;
  const aboutResult = validateAbout(about);
  const furthestAllowed: WizardStep = loan?.ok ? (aboutResult.ok ? 3 : 2) : 1;

  useEffect(() => {
    function onPopState() {
      setStep(Math.min(readStep(), furthestAllowed) as WizardStep);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [furthestAllowed]);

  const goTo = useCallback((next: WizardStep) => {
    const url = new URL(window.location.href);
    if (next === 1) url.searchParams.delete("step");
    else url.searchParams.set("step", String(next));
    const depth = Number((window.history.state as { lwApplyDepth?: number } | null)?.lwApplyDepth ?? 0);
    window.history.pushState({ ...(window.history.state ?? {}), lwApplyDepth: depth + 1 }, "", url);
    setStep(next);
  }, []);

  const firstStepRender = useRef(true);
  /** After a 422 amount_above_limit, land on the amount field rather than the step heading. */
  const focusAmountNext = useRef(false);
  useEffect(() => {
    frame?.setStep(step);
    if (firstStepRender.current) {
      firstStepRender.current = false;
      return;
    }
    if (focusAmountNext.current && step === 1) {
      focusAmountNext.current = false;
      amountRef.current?.focus();
      return;
    }
    headingRef.current?.focus();
  }, [step, frame]);

  const dirty =
    amount !== "" ||
    term !== null ||
    confirmed ||
    ABOUT_FIELDS.some((f) => about[f] !== EMPTY_ABOUT[f]);
  useEffect(() => {
    frame?.setDirty(dirty && !pending);
  }, [dirty, pending, frame]);

  // --- Quote -------------------------------------------------------------------------------
  const quoteInput = useMemo(
    () => (product && loan?.ok ? { product, amount: loan.amount, term: loan.term } : null),
    [product, loan?.ok, loan && loan.ok ? loan.amount : null, loan && loan.ok ? loan.term : null], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const { state: quoteState, retry: retryQuote } = useQuote(quoteInput);
  const quote = quoteState.kind === "ready" ? quoteState.quote : null;

  // --- Step actions ------------------------------------------------------------------------
  function continueFromLoan(event: React.FormEvent) {
    event.preventDefault();
    if (frozen) return;
    const result = validateLoan({ amount, term }, product, limit);
    if (!result.ok) {
      setLoanErrors(result.errors);
      if (result.errors.product) productRef.current?.focus();
      else if (result.errors.amount) amountRef.current?.focus();
      else termRef.current?.focus();
      return;
    }
    if (quoteState.kind === "error" && quoteState.code === "term_not_allowed") {
      setLoanErrors({ term: quoteState.message });
      termRef.current?.focus();
      return;
    }
    if (quoteState.kind === "error" && quoteState.unavailable) {
      productRef.current?.focus();
      return;
    }
    setLoanErrors({});
    setFailure(null);
    goTo(2);
  }

  function continueFromAbout(event: React.FormEvent) {
    event.preventDefault();
    const result = validateAbout(about);
    if (!result.ok) {
      setAboutErrors(result.errors);
      const first = ABOUT_FIELDS.find((f) => result.errors[f]);
      if (first) aboutRefs.current[first]?.focus();
      return;
    }
    setAboutErrors({});
    goTo(3);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (inFlightRef.current || !product) return;
    const loanResult = validateLoan({ amount, term }, product, limit);
    const aboutCheck = validateAbout(about);
    if (!loanResult.ok) return goTo(1);
    if (!aboutCheck.ok) return goTo(2);
    if (!confirmed) {
      setConfirmError("Please confirm that the information you've given is true.");
      confirmRef.current?.focus();
      return;
    }
    setConfirmError(null);
    const body = buildSubmitBody(product, loanResult, aboutCheck.details);

    inFlightRef.current = true;
    setPending(true);
    setFailure(null);
    const keyStore = keyStoreRef.current!;
    const key = keyStore.keyFor(body);
    const response = await submitApplication(body, key);
    if (response.ok) {
      keyStore.reset();
      // Stay "pending" while navigating so the button cannot be pressed again.
      router.push(`/applications/${encodeURIComponent(response.data.id)}?submitted=1`);
      return;
    }
    const retryable = shouldKeepKeyAfterFailure(response.status, response.code);
    if (!retryable) keyStore.reset();
    const needsIdentity = response.code === "identity_not_submitted";
    const base = { retryable, needsSignIn: response.status === 401, needsIdentity };
    if (response.code === "amount_above_limit") {
      const reported = response.limit ?? limitAmount;
      if (response.limit) setLimitOverride(response.limit);
      const message = reported
        ? `You can borrow up to ${formatUGX(reported)} right now. Please lower the amount.`
        : "This amount is above your borrowing limit. Please lower the amount.";
      setLoanErrors({ amount: message });
      setFailure({ ...base, retryable: false, message, editLoan: true });
      inFlightRef.current = false;
      setPending(false);
      focusAmountNext.current = true;
      goTo(1);
      return;
    } else if (response.code === "borrowing_frozen") {
      void loadLimit();
      setFailure({
        ...base,
        retryable: false,
        needsSupport: true,
        message:
          "New loans are paused on your account until an overdue loan is repaid. Our Support team can help you with a plan.",
      });
    } else if (response.code === "limit_policy_missing") {
      setFailure({
        ...base,
        retryable: false,
        message: "Borrowing limits aren't set up yet, so we can't take applications just now. Please try again later.",
      });
    } else if (response.code === "term_not_allowed") {
      const message = `That term isn't available for this loan any more. Please choose one of the terms shown.`;
      setLoanErrors({ term: message });
      setFailure({ ...base, retryable: false, message, editLoan: true });
    } else {
      setFailure({
        ...base,
        message: needsIdentity
          ? "Before you can apply, please verify your identity with your National ID."
          : response.message,
      });
    }
    inFlightRef.current = false;
    setPending(false);
  }

  const updateAbout = <K extends AboutField>(field: K, value: AboutInput[K]) => {
    setAbout((current) => ({ ...current, [field]: value }));
    if (aboutErrors[field]) setAboutErrors((e) => ({ ...e, [field]: undefined }));
  };

  // --- Render ------------------------------------------------------------------------------
  const heading = (
    <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold tracking-tight outline-none sm:text-2xl">
      {STEP_TITLES[step]}
    </h2>
  );

  return (
    <div className="flex flex-col gap-6">
      {overlay ? null : <StepIndicator step={step} />}

      {step === 1 ? (
        <form noValidate onSubmit={continueFromLoan} className="flex flex-col gap-6">
          {heading}
          {failure?.editLoan ? (
            <div className="alert-error" role="alert">
              <p>{failure.message}</p>
            </div>
          ) : null}
          {products.kind === "loading" ? (
            <div aria-busy="true">
              <p role="status" className="sr-only">
                Loading loans…
              </p>
              <div className="h-24 animate-pulse rounded-card bg-surface-raised" aria-hidden="true" />
            </div>
          ) : null}
          {products.kind === "error" ? (
            <div className="alert-error space-y-3" role="alert">
              <p>We couldn&apos;t load our loans. {products.message}</p>
              <button type="button" className="btn-secondary" onClick={() => void loadProducts()}>
                <Icon name="refresh-cw" size={18} />
                Try again
              </button>
            </div>
          ) : null}
          {products.kind === "loaded" && products.items.length === 0 ? (
            <div className="notice-info" role="status">
              <p className="font-semibold">No loans are open for applications right now.</p>
              <p className="mt-1">Please check again later.</p>
            </div>
          ) : null}

          {products.kind === "loaded" && products.items.length > 1 ? (
            <ChoiceGroup
              legend="Which loan?"
              name="product"
              firstRef={productRef}
              value={selectedKey}
              onChange={(key) => {
                if (key !== selectedKey) setTerm(null);
                setSelectedKey(key);
                setLoanErrors((e) => ({ ...e, product: undefined, term: undefined }));
              }}
              error={loanErrors.product}
              columns="sm:grid-cols-1"
              options={products.items.map((p) => ({
                value: productKey(p),
                label: productLabel(p.product_id),
                hint: productHint(p),
                icon: p.term_unit === "day" ? ("clock" as const) : ("calendar-check" as const),
              }))}
            />
          ) : null}

          <LimitNotice state={limitState} frozen={frozen} limitAmount={limitAmount} onRetry={() => void loadLimit()} />

          {product && !frozen ? (
            <LoanFields
              product={product}
              limit={limit}
              amount={amount}
              setAmount={(v) => {
                setAmount(v);
                if (loanErrors.amount) setLoanErrors((e) => ({ ...e, amount: undefined }));
              }}
              term={term}
              setTerm={(t) => {
                setTerm(t);
                if (loanErrors.term) setLoanErrors((e) => ({ ...e, term: undefined }));
              }}
              errors={loanErrors}
              amountRef={amountRef}
              termRef={termRef}
              single={products.kind === "loaded" && products.items.length === 1}
            />
          ) : null}

          {product && !frozen ? (
            <section aria-labelledby={`${ids}-quote`} className="flex flex-col gap-3">
              <h3 id={`${ids}-quote`} className="text-base font-semibold">
                What it costs
              </h3>
              <div aria-live="polite" className="sr-only">
                {quoteState.kind === "ready"
                  ? quoteAnnouncement(quoteState.quote)
                  : quoteState.kind === "error"
                    ? quoteState.message
                    : ""}
              </div>
              {quoteState.kind === "idle" ? (
                <p className="rounded-card border border-dashed border-line p-4 text-sm text-text-muted">
                  Enter an amount and choose a term to see exactly what you would repay. Checking is free and
                  doesn&apos;t commit you to anything.
                </p>
              ) : null}
              {quoteState.kind === "loading" && !quoteState.previous ? (
                <div className="h-40 animate-pulse rounded-card bg-surface-raised" aria-hidden="true" />
              ) : null}
              {quoteState.kind === "loading" && quoteState.previous ? <QuoteSummary quote={quoteState.previous} stale /> : null}
              {quote ? <QuoteSummary quote={quote} /> : null}
              {quoteState.kind === "error" ? (
                <div className="alert-error space-y-3">
                  <p>{quoteState.message}</p>
                  {quoteState.unavailable ? (
                    <button type="button" className="btn-secondary" onClick={() => void loadProducts()}>
                      <Icon name="refresh-cw" size={18} />
                      Show available loans
                    </button>
                  ) : (
                    <button type="button" className="btn-secondary" onClick={retryQuote}>
                      <Icon name="refresh-cw" size={18} />
                      Try again
                    </button>
                  )}
                </div>
              ) : null}
            </section>
          ) : null}

          <div className="flex justify-end">
            <button
              type="submit"
              className="btn-primary w-full sm:w-auto"
              disabled={products.kind !== "loaded" || products.items.length === 0 || frozen}
            >
              Continue
              <Icon name="arrow-right" size={20} />
            </button>
          </div>
        </form>
      ) : null}

      {step === 2 ? (
        <form noValidate onSubmit={continueFromAbout} className="flex flex-col gap-6">
          <div>
            {heading}
            <p className="mt-1 text-sm text-text-muted">
              A few questions so we only lend what you can comfortably repay. Rough figures are fine.
            </p>
          </div>
          <ChoiceGroup
            legend="Where does most of your income come from?"
            name="income_source"
            firstRef={(el) => {
              aboutRefs.current.incomeSource = el;
            }}
            value={about.incomeSource}
            onChange={(v) => updateAbout("incomeSource", v)}
            error={aboutErrors.incomeSource}
            options={INCOME_SOURCES.map((s) => ({ ...s, icon: INCOME_ICONS[s.value] }))}
          />
          <MoneyField
            ref={(el) => {
              aboutRefs.current.monthlyIncome = el;
            }}
            label="Monthly income"
            name="monthly_income"
            why="Why we ask: to make sure the repayments fit your income."
            hint="What you usually receive in a month, after any deductions."
            value={about.monthlyIncome}
            onChange={(v) => updateAbout("monthlyIncome", v)}
            error={aboutErrors.monthlyIncome}
          />
          <MoneyField
            ref={(el) => {
              aboutRefs.current.existingLoans = el;
            }}
            label="Repayments on other loans, each month"
            name="existing_loans"
            why="Why we ask: so a new loan doesn't stretch you too far."
            hint="Banks, SACCOs, mobile loans or other lenders. Enter 0 if you have none."
            value={about.existingLoans}
            onChange={(v) => updateAbout("existingLoans", v)}
            error={aboutErrors.existingLoans}
          />
          <div className="flex flex-col gap-3">
            <ChoiceGroup
              legend="What is the loan for?"
              name="purpose"
              variant="chips"
              firstRef={(el) => {
                aboutRefs.current.purposeChoice = el;
              }}
              value={about.purposeChoice}
              onChange={(v) => updateAbout("purposeChoice", v)}
              error={aboutErrors.purposeChoice}
              options={[...PURPOSES, OTHER_PURPOSE].map((p) => ({ value: p, label: p }))}
            />
            {about.purposeChoice === OTHER_PURPOSE ? (
              <PurposeOther
                inputRef={(el) => {
                  aboutRefs.current.purposeOther = el;
                }}
                value={about.purposeOther}
                onChange={(v) => updateAbout("purposeOther", v)}
                error={aboutErrors.purposeOther}
              />
            ) : null}
          </div>
          <MoneyField
            ref={(el) => {
              aboutRefs.current.weeklyAffordable = el;
            }}
            label="How much could you comfortably repay each week?"
            name="weekly_affordable_repayment"
            why="Why we ask: you know your budget best. We use it to check the loan suits you."
            value={about.weeklyAffordable}
            onChange={(v) => updateAbout("weeklyAffordable", v)}
            error={aboutErrors.weeklyAffordable}
          />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button type="button" className="btn btn-outline" onClick={() => window.history.back()}>
              <Icon name="arrow-left" size={20} />
              Back
            </button>
            <button type="submit" className="btn-primary">
              Continue
              <Icon name="arrow-right" size={20} />
            </button>
          </div>
        </form>
      ) : null}

      {step === 3 && product && loan?.ok && aboutResult.ok ? (
        <form noValidate onSubmit={submit} aria-busy={pending} className="flex flex-col gap-6">
          {heading}
          <ReviewSection title="Your loan" onEdit={() => goTo(1)} editLabel="Edit your loan">
            <ReviewRow label="Loan">{productLabel(product.product_id)}</ReviewRow>
            <ReviewRow label="Amount">{formatUGX(BigInt(loan.amount))}</ReviewRow>
            <ReviewRow label="Term">{formatTerm(loan.term, product.term_unit)}</ReviewRow>
          </ReviewSection>
          {quote ? (
            <QuoteSummary quote={quote} />
          ) : quoteState.kind === "loading" ? (
            <div className="h-40 animate-pulse rounded-card bg-surface-raised" aria-hidden="true" />
          ) : (
            <p className="alert-error">
              We couldn&apos;t load the price just now. You&apos;ll see every cost in full in your offer before you
              accept anything.
            </p>
          )}
          <ReviewSection title="About you" onEdit={() => goTo(2)} editLabel="Edit about you">
            <ReviewRow label="Income from">
              {INCOME_SOURCES.find((s) => s.value === aboutResult.details.income_source)?.label}
            </ReviewRow>
            <ReviewRow label="Monthly income">{formatUGX(BigInt(aboutResult.details.monthly_income))}</ReviewRow>
            <ReviewRow label="Other loan repayments">{formatUGX(BigInt(aboutResult.details.existing_loans))}</ReviewRow>
            <ReviewRow label="Loan is for">{aboutResult.details.purpose}</ReviewRow>
            <ReviewRow label="You can repay weekly">
              {formatUGX(BigInt(aboutResult.details.weekly_affordable_repayment))}
            </ReviewRow>
          </ReviewSection>

          <section aria-labelledby={`${ids}-disclosure`} className="disclosure">
            <h3 id={`${ids}-disclosure`} className="text-base font-semibold">
              Before you apply
            </h3>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>This is an application, not a loan offer. Submitting it does not commit you to borrow.</li>
              <li>
                The interest rate, fees and total cost of credit are set by the approved product version and will be
                shown to you in full at the offer stage, before you accept anything.
              </li>
              <li>No money is sent until a loan is approved, accepted by you and disbursed.</li>
            </ul>
          </section>

          <div>
            <label className="flex cursor-pointer items-start gap-3 rounded-button border border-line p-4 hover:bg-surface-raised">
              <input
                ref={confirmRef}
                type="checkbox"
                checked={confirmed}
                onChange={(e) => {
                  setConfirmed(e.target.checked);
                  if (e.target.checked) setConfirmError(null);
                }}
                aria-invalid={confirmError ? true : undefined}
                aria-describedby={confirmError ? `${ids}-confirm-error` : undefined}
                className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand-green-text)]"
                disabled={pending}
              />
              <span className="text-sm leading-relaxed">The information I&apos;ve given is true.</span>
            </label>
            {confirmError ? <FieldError id={`${ids}-confirm-error`}>{confirmError}</FieldError> : null}
          </div>

          <div aria-live="assertive">
            {failure ? (
              <div className="alert-error" role="alert">
                <p>{failure.message}</p>
                {failure.retryable ? (
                  <p className="mt-1">
                    It is safe to press <strong>Submit application</strong> again: a retry of the same application will
                    not create a duplicate.
                  </p>
                ) : null}
                {failure.needsSignIn ? (
                  <p className="mt-1">
                    <Link href="/signin?next=/apply" className="link">
                      Log in again
                    </Link>
                  </p>
                ) : null}
                {failure.editLoan ? (
                  <p className="mt-1">
                    <button type="button" className="link min-h-11" onClick={() => goTo(1)}>
                      Change your loan
                    </button>
                  </p>
                ) : null}
                {failure.needsSupport ? (
                  <p className="mt-1">
                    <Link href="/help#contact" className="link">
                      Contact Support
                    </Link>
                  </p>
                ) : null}
                {failure.needsIdentity ? (
                  <p className="mt-1">
                    <Link href="/verify-identity?next=apply" className="link">
                      Verify your identity
                    </Link>
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          <div aria-live="polite" className="sr-only">
            {pending ? "Submitting your application…" : ""}
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
            <button type="button" className="btn btn-outline" onClick={() => window.history.back()} disabled={pending}>
              <Icon name="arrow-left" size={20} />
              Back
            </button>
            <button type="submit" className="btn-primary" disabled={pending}>
              {pending ? "Submitting…" : "Submit application"}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export function StepIndicator({ step, compact = false }: { step: WizardStep; compact?: boolean }) {
  return (
    <div>
      <p className={`${compact ? "text-xs" : "text-sm"} font-semibold text-brand-green-text`}>
        Step {step} of 3<span className={compact ? "sr-only" : ""}>: {STEP_TITLES[step]}</span>
      </p>
      <ol className={`${compact ? "mt-1.5" : "mt-2"} flex gap-2`} aria-hidden="true">
        {([1, 2, 3] as const).map((n) => (
          <li key={n} className="flex-1">
            <span className={`block ${compact ? "h-1" : "h-1.5"} rounded-full ${n <= step ? "bg-brand-mint" : "bg-line"}`} />
            {compact ? null : (
              <span className={`mt-1.5 hidden text-xs sm:block ${n === step ? "font-semibold text-text" : "text-text-muted"}`}>
                {STEP_TITLES[n]}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

function LoanFields({
  product,
  limit,
  amount,
  setAmount,
  term,
  setTerm,
  errors,
  amountRef,
  termRef,
  single,
}: {
  product: PublishedProduct;
  /** The borrower's current limit (ADR 0007), or null when unknown: the backend still enforces it. */
  limit: bigint | null;
  amount: string;
  setAmount: (v: string) => void;
  term: number | null;
  setTerm: (t: number) => void;
  errors: LoanErrors;
  amountRef: React.Ref<HTMLInputElement>;
  termRef: React.Ref<HTMLInputElement>;
  single: boolean;
}) {
  const id = useId();
  const { min, max } = productBounds(product, limit);
  const chips = amountChips(product, limit);
  const parsed = parseAmountInput(amount);
  const step = sliderStep(product, limit);
  const capped = limitCaps(product, limit);
  const unavailable = max < min;
  const days = product.term_unit === "day";
  const sliderOk = max <= BigInt(Number.MAX_SAFE_INTEGER) && max > min;
  const sliderValue = parsed && BigInt(parsed) >= min && BigInt(parsed) <= max ? Number(parsed) : Number(min);
  const terms = termOptions(product);

  return (
    <>
      {single ? (
        <p className="flex items-center gap-2 text-sm text-text-muted">
          <Icon name="banknote" size={18} className="text-brand-green-text" />
          {productLabel(product.product_id)}
        </p>
      ) : null}
      {limit !== null && !unavailable ? (
        <p className="flex items-center gap-2 rounded-card bg-mint-wash px-4 py-3 font-semibold" data-testid="borrow-up-to">
          <Icon name="wallet" size={20} className="shrink-0 text-brand-green-text" />
          <span>
            You can borrow up to <span className="tabular-nums">{formatUGX(max)}</span>
            {capped ? null : <span className="font-normal text-text-muted"> (this loan&apos;s maximum)</span>}
          </span>
        </p>
      ) : null}
      {unavailable ? (
        <div className="notice-info" role="status">
          <p className="font-semibold">This loan starts at {formatUGX(min)}.</p>
          <p className="mt-1">
            Your borrowing limit is {formatUGX(max)} right now. Repay on time to raise it, or choose another loan if one is
            shown.
          </p>
        </div>
      ) : null}
      <div className="flex flex-col gap-3">
        <MoneyField
          ref={amountRef}
          label="How much do you want to borrow?"
          name="amount"
          large
          hint={
            unavailable ? undefined : `Between ${formatUGX(min)} and ${formatUGX(max)}, whole shillings.`
          }
          value={amount}
          onChange={setAmount}
          error={errors.amount}
        />
        {chips.length > 0 ? (
          <div role="group" aria-label="Quick amounts" className="flex flex-wrap gap-2">
            {chips.map((chip) => {
              const active = parsed === chip.toString();
              return (
                <button
                  key={chip.toString()}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setAmount(groupDigits(chip.toString()))}
                  className={`min-h-11 rounded-chip border px-4 text-sm font-semibold tabular-nums transition-colors duration-150 motion-reduce:transition-none ${
                    active
                      ? "border-brand-green-text bg-mint-wash text-text ring-1 ring-brand-green-text"
                      : "border-line bg-surface text-text hover:border-text-muted"
                  }`}
                >
                  {formatUGX(chip)}
                </button>
              );
            })}
          </div>
        ) : null}
        {sliderOk ? (
          <div>
            <label htmlFor={`${id}-slider`} className="sr-only">
              Amount slider
            </label>
            <input
              id={`${id}-slider`}
              type="range"
              min={Number(min)}
              max={Number(max)}
              step={step}
              value={sliderValue}
              aria-valuetext={formatUGX(BigInt(sliderValue))}
              onChange={(e) => setAmount(groupDigits(e.target.value))}
              className="h-11 w-full cursor-pointer accent-[var(--color-brand-green-text)]"
            />
            <div className="flex justify-between text-xs text-text-muted tabular-nums" aria-hidden="true">
              <span>{formatUGX(min)}</span>
              <span>{formatUGX(max)}</span>
            </div>
          </div>
        ) : null}
      </div>

      <ChoiceGroup
        legend={days ? "When will you repay?" : "Over how many months?"}
        why={
          product.repayment_style === "single"
            ? "You repay everything in one payment at the end. A shorter term costs less interest."
            : "Longer terms mean smaller payments but more interest in total."
        }
        name="term"
        variant="buttons"
        firstRef={termRef}
        value={term === null ? null : String(term)}
        onChange={(v) => setTerm(Number(v))}
        error={errors.term}
        options={terms.map((t) => ({ value: String(t), label: days ? formatTerm(t, "day") : String(t) }))}
      />
      <p className="-mt-4 text-xs text-text-muted">
        {term ? `${formatTerm(term, product.term_unit)} selected.` : days ? "Days until your one payment is due." : "Months to repay over."}
      </p>
    </>
  );
}

/** Loading, error and frozen states of the borrower's limit on step 1. */
function LimitNotice({
  state,
  frozen,
  limitAmount,
  onRetry,
}: {
  state: LimitState;
  frozen: boolean;
  limitAmount: string | null;
  onRetry: () => void;
}) {
  if (state.kind === "loading") {
    return (
      <div aria-busy="true">
        <p role="status" className="sr-only">
          Checking your borrowing limit…
        </p>
        <div className="h-12 animate-pulse rounded-card bg-surface-raised" aria-hidden="true" />
      </div>
    );
  }
  if (state.kind === "error") {
    return (
      <div className="notice-info space-y-2" role="status">
        <p>We couldn&apos;t check your borrowing limit just now. You can still continue: we check it again when you apply.</p>
        <button type="button" className="btn-secondary" onClick={onRetry}>
          <Icon name="refresh-cw" size={18} />
          Check again
        </button>
      </div>
    );
  }
  if (state.kind === "not_set_up") {
    return (
      <div className="notice-info" role="status" data-testid="limit-not-set-up">
        <p className="font-semibold">Borrowing limits aren&apos;t set up yet</p>
        <p className="mt-1">
          You can check what a loan would cost, but we can&apos;t take applications until limits are ready. Please try again
          later.
        </p>
      </div>
    );
  }
  if (frozen) {
    return (
      <div className="rounded-card border border-line bg-surface-raised p-4" role="status" data-testid="limit-frozen">
        <p className="flex items-start gap-2 font-semibold">
          <Icon name="info" size={18} className="mt-0.5 shrink-0 text-brand-green-text" />
          New loans are paused for now
        </p>
        <p className="mt-1 text-sm text-text-muted">
          This happens when a loan is well past its due date. Once it is repaid you can apply again
          {limitAmount ? <> for up to {formatUGX(limitAmount)}</> : null}. We&apos;re here to help with a payment plan.
        </p>
        <Link href="/help#contact" className="link mt-2 inline-flex min-h-11 items-center gap-1 font-semibold">
          Contact Support
          <Icon name="arrow-right" size={18} />
        </Link>
      </div>
    );
  }
  return null;
}

function PurposeOther({
  inputRef,
  value,
  onChange,
  error,
}: {
  inputRef: React.Ref<HTMLInputElement>;
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold">
        Tell us what it&apos;s for
      </label>
      <WhyWeAsk id={`${id}-why`}>A few words is enough, for example &quot;a new sewing machine&quot;.</WhyWeAsk>
      <input
        ref={inputRef}
        id={id}
        name="purpose_other"
        type="text"
        maxLength={PURPOSE_MAX}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-why${error ? ` ${id}-error` : ""}`}
        className="auth-input mt-2"
      />
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </div>
  );
}

function ReviewSection({
  title,
  onEdit,
  editLabel,
  children,
}: {
  title: string;
  onEdit: () => void;
  editLabel: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-card border border-line bg-surface-raised p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-semibold">{title}</h3>
        <button type="button" onClick={onEdit} aria-label={editLabel} className="link inline-flex min-h-11 items-center gap-1 text-sm">
          <Icon name="pencil" size={16} />
          Edit
        </button>
      </div>
      <dl className="mt-1 divide-y divide-line text-sm">{children}</dl>
    </section>
  );
}

function ReviewRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}
