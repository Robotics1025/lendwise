"use client";

import type { OnboardingRequest } from "@lendwise/api-types";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { BRAND } from "@/content/brand";
import { SIGNUP_NAME_KEY } from "@/lib/auth/signup-name";
import { fullNameError, normaliseUgMobile } from "@/lib/auth/validation";

import { AuthField } from "../auth/AuthField";
import { Icon } from "../Icon";
import { IdentityVerification } from "../identity/IdentityVerification";

type Step = 1 | 2 | 3 | 4;
const MUST_AGREE = `You need to agree to this to use ${BRAND.name}.`;

/**
 * Three short steps after the email is confirmed (research: explain why each thing is asked,
 * minimum data, marketing opt-in unticked by default): details, consents, then identity
 * verification (ADR 0006). The account counts as onboarded once consents are saved, so identity
 * can be skipped here and finished later from the dashboard; applying needs it submitted.
 */
export function OnboardingFlow({ initialName, email }: { initialName: string; email: string | null }) {
  const [step, setStep] = useState<Step>(1);
  const [fullName, setFullName] = useState(initialName);
  const [phone, setPhone] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const [creditCheck, setCreditCheck] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [consentErrors, setConsentErrors] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [identitySubmitted, setIdentitySubmitted] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Pre-fill the name typed on the sign-up form, if this browser still has it.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIGNUP_NAME_KEY);
      if (saved) {
        localStorage.removeItem(SIGNUP_NAME_KEY);
        if (!initialName) setFullName(saved);
      }
    } catch {
      // Storage blocked: the borrower types the name here instead.
    }
  }, [initialName]);

  // Move focus to each new step's heading so screen-reader users hear where they are.
  useEffect(() => {
    // Step 3 manages its own headings (loading, form, status).
    if (step !== 3) headingRef.current?.focus();
  }, [step]);

  function continueFromDetails(event: React.FormEvent) {
    event.preventDefault();
    const nError = fullNameError(fullName);
    const pError = normaliseUgMobile(phone)
      ? null
      : "Enter an MTN or Airtel number in your name, like 0772 123 456.";
    setNameError(nError);
    setPhoneError(pError);
    if (!nError && !pError) setStep(2);
  }

  async function agree(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!privacy || !creditCheck) {
      setConsentErrors(true);
      return;
    }
    setPending(true);
    setSaveError(null);
    const body: OnboardingRequest = {
      full_name: fullName.trim(),
      mobile_money_number: normaliseUgMobile(phone)!,
      consents: { privacy_notice: true, credit_reference_check: true, marketing },
    };
    try {
      const response = await fetch("/api/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.ok) {
        // No router.refresh(): the setup layout would redirect a finished borrower to "/" before
        // they see this confirmation. The links below load the portal fresh.
        setStep(3);
        return;
      }
      setSaveError("We couldn't save your details just now. Please try again in a moment.");
    } catch {
      setSaveError("We couldn't save your details just now. Please try again in a moment.");
    } finally {
      setPending(false);
    }
  }

  const firstName = fullName.trim().split(/\s+/)[0] ?? "";

  return (
    <div className="flex flex-col gap-8">
      {step < 4 ? (
        <div>
          <p className="text-sm font-semibold text-brand-green-text">Step {step} of 3</p>
          <div className="mt-2 flex gap-2" aria-hidden="true">
            {[1, 2, 3].map((n) => (
              <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= step ? "bg-brand-mint" : "bg-line"}`} />
            ))}
          </div>
        </div>
      ) : null}

      {step === 1 ? (
        <form noValidate onSubmit={continueFromDetails} className="flex flex-col gap-5">
          <div>
            <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
              Tell us about you
            </h1>
            <p className="mt-2 text-text-muted">
              {email ? <>Your email {email} is confirmed. </> : null}We use these to match your loan to your national
              ID and send money only to a line in your name.
            </p>
          </div>
          <AuthField
            label="Full name"
            name="name"
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            hint="As it appears on your national ID."
            error={nameError}
          />
          <AuthField
            label="Mobile money number"
            name="tel"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            hint="MTN MoMo or Airtel Money, registered in your name. Your loan is sent here."
            error={phoneError}
          />
          <button type="submit" className="btn-primary w-full">
            Continue
          </button>
        </form>
      ) : null}

      {step === 2 ? (
        <form noValidate onSubmit={agree} className="flex flex-col gap-5">
          <div>
            <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
              Your data, your choice
            </h1>
            <p className="mt-2 text-text-muted">
              We never read your contacts, messages or call logs, and we never contact your family or friends.
            </p>
          </div>
          <Consent
            checked={privacy}
            onChange={setPrivacy}
            error={consentErrors && !privacy ? MUST_AGREE : null}
            label={
              <>
                I have read the{" "}
                <a href="/legal/privacy" className="link" target="_blank" rel="noreferrer">
                  privacy notice
                </a>{" "}
                and agree to {BRAND.name} using my details to provide loans.
              </>
            }
          />
          <Consent
            checked={creditCheck}
            onChange={setCreditCheck}
            error={consentErrors && !creditCheck ? MUST_AGREE : null}
            label={<>I agree to a credit reference check when I apply for a loan, and to my repayments being reported.</>}
          />
          <Consent
            checked={marketing}
            onChange={setMarketing}
            label={<>Send me news and offers by SMS or email (optional — you can stop any time).</>}
          />
          {saveError ? (
            <p role="alert" className="rounded-button bg-danger-wash px-4 py-3 text-sm text-danger">
              {saveError}
            </p>
          ) : null}
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <button type="button" className="btn btn-outline sm:w-40" onClick={() => setStep(1)}>
              Back
            </button>
            <button type="submit" className="btn-primary flex-1" disabled={pending}>
              {pending ? "Saving…" : "Agree and continue"}
            </button>
          </div>
        </form>
      ) : null}

      {step === 3 ? (
        <IdentityVerification
          variant="onboarding"
          onSubmitted={() => {
            setIdentitySubmitted(true);
            setStep(4);
          }}
          onSkip={() => {
            setIdentitySubmitted(false);
            setStep(4);
          }}
        />
      ) : null}

      {step === 4 && !identitySubmitted ? (
        <div className="flex flex-col items-center gap-5 text-center">
          <span className="flex size-20 items-center justify-center rounded-full bg-mint-wash text-brand-green-text">
            <Icon name="id-card" size={44} />
          </span>
          <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
            Your account is ready{firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="max-w-md text-text-muted">
            One more thing before you can apply: verify your identity with your National ID. It takes about 3 minutes.
          </p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link href="/verify-identity" className="btn-primary">
              Verify your identity
            </Link>
            <Link href="/" className="btn btn-outline">
              Go to my dashboard
            </Link>
          </div>
        </div>
      ) : null}

      {step === 4 && identitySubmitted ? (
        <div className="flex flex-col items-center gap-5 text-center">
          <span className="flex size-20 items-center justify-center rounded-full bg-mint-wash text-brand-green-text">
            <Icon name="circle-check" size={44} />
          </span>
          <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
            You&apos;re all set{firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="max-w-md text-text-muted">
            We&apos;re checking your ID, usually within 1 working day, and you can apply while we check. When you
            apply, you&apos;ll see the total you repay, every fee and every payment before you accept anything.
          </p>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link href="/apply" className="btn-primary">
              Apply for a loan
            </Link>
            <Link href="/" className="btn btn-outline">
              Go to my dashboard
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Consent({
  checked,
  onChange,
  label,
  error,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: React.ReactNode;
  error?: string | null;
}) {
  return (
    <div>
      <label className="flex cursor-pointer items-start gap-3 rounded-button border border-line p-4 hover:bg-surface-raised">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          aria-invalid={error ? true : undefined}
          className="mt-0.5 size-5 shrink-0 accent-[var(--color-brand-green-text)]"
        />
        <span className="text-sm leading-relaxed">{label}</span>
      </label>
      {error ? <p className="mt-1.5 text-sm font-medium text-danger">{error}</p> : null}
    </div>
  );
}
