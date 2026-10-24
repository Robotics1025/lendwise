"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { submitApplication } from "@/lib/client-api";
import {
  createIdempotencyKeyStore,
  shouldKeepKeyAfterFailure,
  type IdempotencyKeyStore,
  type KeyGenerator,
} from "@/lib/idempotency";
import { formatAmountInput, formatUGX, parseAmountInput } from "@/lib/money";
import { DEV_PRODUCT, type Product } from "@/lib/product";
import { rememberApplication } from "@/lib/recent-applications";
import { formatTerm } from "@/lib/format";
import {
  validateApplication,
  type ApplicationFormErrors,
  type ApplicationFormInput,
} from "@/lib/validation";

interface ApplyFormProps {
  borrowerId: string;
  product?: Product;
  /** Injectable for tests; defaults to crypto.randomUUID. */
  generateKey?: KeyGenerator;
}

interface SubmitFailure {
  message: string;
  retryable: boolean;
  needsSignIn: boolean;
}

export function ApplyForm({ borrowerId, product = DEV_PRODUCT, generateKey }: ApplyFormProps) {
  const router = useRouter();
  const ids = useId();
  const amountId = `${ids}-amount`;
  const termId = `${ids}-term`;

  const keyStoreRef = useRef<IdempotencyKeyStore | null>(null);
  if (keyStoreRef.current === null) keyStoreRef.current = createIdempotencyKeyStore(generateKey);
  // Synchronous guard: a double-click can fire twice before React re-renders `disabled`.
  const inFlightRef = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const termRef = useRef<HTMLSelectElement>(null);

  const [input, setInput] = useState<ApplicationFormInput>({ amount: "", termMonths: "" });
  const [touched, setTouched] = useState<{ amount: boolean; termMonths: boolean }>({
    amount: false,
    termMonths: false,
  });
  const [errors, setErrors] = useState<ApplicationFormErrors>({});
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<SubmitFailure | null>(null);

  function revalidate(next: ApplicationFormInput, fields: { amount: boolean; termMonths: boolean }) {
    const result = validateApplication(next, product);
    const all = result.ok ? {} : result.errors;
    setErrors({
      amount: fields.amount ? all.amount : undefined,
      termMonths: fields.termMonths ? all.termMonths : undefined,
    });
  }

  function update(field: keyof ApplicationFormInput, value: string) {
    const next = { ...input, [field]: value };
    setInput(next);
    if (touched[field]) revalidate(next, touched);
  }

  function blur(field: keyof ApplicationFormInput) {
    const nextTouched = { ...touched, [field]: true };
    setTouched(nextTouched);
    revalidate(input, nextTouched);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (inFlightRef.current) return;

    const allTouched = { amount: true, termMonths: true };
    setTouched(allTouched);
    const result = validateApplication(input, product);
    if (!result.ok) {
      setErrors(result.errors);
      setFailure(null);
      (result.errors.amount ? amountRef.current : termRef.current)?.focus();
      return;
    }
    setErrors({});

    inFlightRef.current = true;
    setPending(true);
    setFailure(null);

    const keyStore = keyStoreRef.current!;
    const key = keyStore.keyFor(result.body);
    const response = await submitApplication(result.body, key);

    if (response.ok) {
      keyStore.reset();
      rememberApplication(borrowerId, response.data.id);
      // Stay "pending" while navigating so the button cannot be pressed again.
      router.push(`/applications/${encodeURIComponent(response.data.id)}?submitted=1`);
      return;
    }

    const retryable = shouldKeepKeyAfterFailure(response.status, response.code);
    if (!retryable) keyStore.reset();
    setFailure({
      message: response.message,
      retryable,
      needsSignIn: response.status === 401,
    });
    inFlightRef.current = false;
    setPending(false);
  }

  const parsedAmount = parseAmountInput(input.amount);
  const amountDescribedBy = [`${amountId}-hint`, errors.amount ? `${amountId}-error` : null]
    .filter(Boolean)
    .join(" ");
  const termDescribedBy = [`${termId}-hint`, errors.termMonths ? `${termId}-error` : null]
    .filter(Boolean)
    .join(" ");
  const termOptions = Array.from(
    { length: product.maxTermMonths - product.minTermMonths + 1 },
    (_, i) => product.minTermMonths + i,
  );

  return (
    <form onSubmit={onSubmit} noValidate aria-busy={pending} className="space-y-6">
      {product.isDevFixture ? (
        <p className="notice-dev" role="note">
          <strong>Development fixture:</strong> the limits below ({formatUGX(product.minAmount)}–
          {formatUGX(product.maxAmount)}, {product.minTermMonths}–{product.maxTermMonths} months) come
          from a test product fixture, not approved lending policy.
        </p>
      ) : null}

      <div>
        <label htmlFor={amountId} className="label">
          Amount to borrow (UGX)
        </label>
        <p id={`${amountId}-hint`} className="hint">
          Between {formatUGX(product.minAmount)} and {formatUGX(product.maxAmount)}, whole shillings.
          {parsedAmount && !errors.amount ? <> You entered {formatUGX(BigInt(parsedAmount))}.</> : null}
        </p>
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-500"
          >
            UGX
          </span>
          <input
            ref={amountRef}
            id={amountId}
            name="amount"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            className="input pl-14 tabular-nums"
            placeholder="500,000"
            value={input.amount}
            onChange={(e) => update("amount", formatAmountInput(e.target.value))}
            onBlur={() => blur("amount")}
            aria-invalid={errors.amount ? true : undefined}
            aria-describedby={amountDescribedBy}
            disabled={pending}
          />
        </div>
        {errors.amount ? (
          <p id={`${amountId}-error`} className="field-error">
            {errors.amount}
          </p>
        ) : null}
      </div>

      <div>
        <label htmlFor={termId} className="label">
          Loan term
        </label>
        <p id={`${termId}-hint`} className="hint">
          How many months you want to repay over.
        </p>
        <select
          ref={termRef}
          id={termId}
          name="term_months"
          className="input"
          value={input.termMonths}
          onChange={(e) => update("termMonths", e.target.value)}
          onBlur={() => blur("termMonths")}
          aria-invalid={errors.termMonths ? true : undefined}
          aria-describedby={termDescribedBy}
          disabled={pending}
        >
          <option value="">Select a term</option>
          {termOptions.map((months) => (
            <option key={months} value={String(months)}>
              {formatTerm(months)}
            </option>
          ))}
        </select>
        {errors.termMonths ? (
          <p id={`${termId}-error`} className="field-error">
            {errors.termMonths}
          </p>
        ) : null}
      </div>

      <section aria-labelledby={`${ids}-disclosure`} className="disclosure">
        <h2 id={`${ids}-disclosure`} className="text-base font-semibold">
          Before you apply
        </h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>This is an application, not a loan offer. Submitting it does not commit you to borrow.</li>
          <li>
            The interest rate, fees and total cost of credit are set by the approved product version
            and will be shown to you in full at the offer stage, before you accept anything.
          </li>
          <li>No money is sent until a loan is approved, accepted by you and disbursed.</li>
        </ul>
      </section>

      <div aria-live="assertive" className="min-h-0">
        {failure ? (
          <div className="alert-error" role="alert">
            <p>{failure.message}</p>
            {failure.retryable ? (
              <p className="mt-1">
                It is safe to press <strong>Submit application</strong> again: a retry of the same
                application will not create a duplicate.
              </p>
            ) : null}
            {failure.needsSignIn ? (
              <p className="mt-1">
                <Link href="/dev-sign-in" className="link">
                  Go to dev sign-in
                </Link>
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      <div aria-live="polite" className="sr-only">
        {pending ? "Submitting your application…" : ""}
      </div>

      <button type="submit" className="btn-primary w-full sm:w-auto" disabled={pending}>
        {pending ? "Submitting…" : "Submit application"}
      </button>
    </form>
  );
}
