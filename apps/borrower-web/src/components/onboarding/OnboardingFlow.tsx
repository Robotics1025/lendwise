"use client";

import type { IdentityView, OnboardingRequest } from "@lendwise/api-types";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { IdentityDocumentKind } from "@/lib/api-types";
import { normaliseUgMobile } from "@/lib/auth/validation";
import { getIdentity, saveIdentityDetails, submitIdentity } from "@/lib/client-api";
import { createIdempotencyKeyStore } from "@/lib/idempotency";
import { toast } from "@/lib/toast";
import {
  cardNumberError,
  describeMissing,
  formatDateOfBirth,
  groupNin,
  ninError,
  normaliseCardNumber,
  normaliseNin,
} from "@/lib/identity";
import {
  clearDraft,
  dateOfBirthIso,
  DISTRICTS,
  EMPLOYMENT_OPTIONS,
  EMPTY_INCOME,
  EMPTY_PERSONAL,
  groupThousands,
  INCOME_SOURCE_OPTIONS,
  incomeDigits,
  incomeErrors,
  loadDraft,
  maskDate,
  NATIONALITIES,
  personalErrors,
  saveDraft,
  type Errors,
  type IncomeDetails,
  type PersonalDetails,
} from "@/lib/onboarding";

import { Icon } from "../Icon";
import { Spinner } from "../Spinner";
import { describedBy, DropZone, Field, ProfilePhoto } from "./fields";
import { OnboardingShell, StepFooter, StepHeading } from "./OnboardingShell";

type Step = 1 | 2 | 3 | 4;
type Consents = { accurate: boolean; terms: boolean; identity: boolean; credit: boolean };
type IdErrors = { nin?: string; card?: string; form?: string } & Partial<Record<IdentityDocumentKind, string>>;
const NO_CONSENTS: Consents = { accurate: false, terms: false, identity: false, credit: false };
const SAVE_ERROR = "We couldn't save your details just now. Please try again in a moment.";

/**
 * The four onboarding steps from the Figma design: personal information, National ID (details and
 * photos, saved to the backend as they are added), employment and income, then review and consent.
 * "Submit for Review" saves the profile and consents and sends the ID for a manual check (ADR 0006).
 */
export function OnboardingFlow({ initialName, email }: { initialName: string; email: string | null }) {
  const [step, setStep] = useState<Step>(1);
  const [personal, setPersonal] = useState<PersonalDetails>({ ...EMPTY_PERSONAL, fullName: initialName });
  const [income, setIncome] = useState<IncomeDetails>(EMPTY_INCOME);
  const [personalErr, setPersonalErr] = useState<Errors<PersonalDetails>>({});
  const [incomeErr, setIncomeErr] = useState<Errors<IncomeDetails>>({});
  const [identity, setIdentity] = useState<IdentityView | null>(null);
  const [identityLoadError, setIdentityLoadError] = useState<string | null>(null);
  const [nin, setNin] = useState("");
  const [card, setCard] = useState("");
  const [idErr, setIdErr] = useState<IdErrors>({});
  const [fileNames, setFileNames] = useState<Partial<Record<IdentityDocumentKind, string>>>({});
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [consents, setConsents] = useState<Consents>(NO_CONSENTS);
  const [consentErr, setConsentErr] = useState(false);
  const [pending, setPending] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [onboarded, setOnboarded] = useState(false);
  const [done, setDone] = useState(false);
  const [draftNote, setDraftNote] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const detailsKeys = useRef(createIdempotencyKeyStore());
  const submitKeys = useRef(createIdempotencyKeyStore());
  const firstRender = useRef(true);

  // Bring back a draft saved in this browser.
  useEffect(() => {
    const draft = loadDraft();
    if (!draft) return;
    setPersonal((current) => ({ ...draft.personal, fullName: draft.personal.fullName || current.fullName }));
    setIncome(draft.income);
    setStep(Math.min(Math.max(draft.step, 1), 4) as Step);
  }, []);

  const loadIdentity = useCallback(async () => {
    setIdentityLoadError(null);
    const result = await getIdentity();
    if (result.ok) setIdentity(result.data);
    else setIdentityLoadError(result.message);
  }, []);

  useEffect(() => {
    void loadIdentity();
  }, [loadIdentity]);

  // Each new step announces itself: move focus to its heading (not on first load).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [step, done]);

  function go(next: Step) {
    setDraftNote(null);
    setStep(next);
  }

  function onSaveDraft() {
    const saved = saveDraft({ step, personal, income });
    setDraftNote(
      saved ? "Draft saved on this device. Photos you uploaded are already saved." : "We couldn't save a draft in this browser.",
    );
    if (saved) toast.success("Draft saved", "You can pick up where you left off on this device.");
    else toast.error("Couldn't save a draft", "This browser blocked saving. Your details are still on this page.");
  }

  const uploaded = (kind: IdentityDocumentKind) => identity?.documents.some((doc) => doc.kind === kind) ?? false;
  const nameOf = (kind: IdentityDocumentKind, missing = "Not added") =>
    uploaded(kind) ? (fileNames[kind] ?? "Uploaded") : missing;
  const onUploaded = (kind: IdentityDocumentKind) => (view: IdentityView, name: string) => {
    setIdentity(view);
    setFileNames((current) => ({ ...current, [kind]: name }));
    setIdErr((current) => ({ ...current, [kind]: undefined }));
  };

  // --- Step 1 ----------------------------------------------------------------------------------
  function continuePersonal(event: React.FormEvent) {
    event.preventDefault();
    const errors = personalErrors(personal);
    setPersonalErr(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      document.getElementById(`onb-${first}`)?.focus();
      return;
    }
    go(2);
  }

  // --- Step 2 ----------------------------------------------------------------------------------
  const identityLocked = identity?.status === "pending" || identity?.status === "verified";
  const detailsSaved = Boolean(identity?.nin_masked);

  async function continueIdentity(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (identityLocked) return go(3);
    const dob = dateOfBirthIso(personal.dateOfBirth);
    const dobChanged = dob.ok && identity?.date_of_birth !== dob.iso;
    const needDetails = !detailsSaved || nin.trim() !== "" || card.trim() !== "" || dobChanged;
    const errors: IdErrors = {};
    if (needDetails) {
      const n = ninError(nin);
      const c = cardNumberError(card);
      if (n) errors.nin = detailsSaved && !nin.trim() ? "Enter your NIN again to update your details." : n;
      if (c) errors.card = detailsSaved && !card.trim() ? "Enter your card number again to update your details." : c;
    }
    if (!uploaded("id_front")) errors.id_front = "Add a photo of the front of your National ID.";
    if (!uploaded("id_back")) errors.id_back = "Add a photo of the back of your National ID.";
    if (identity?.selfie_required && !uploaded("selfie")) errors.selfie = "Take the selfie before you continue.";
    setIdErr(errors);
    if (errors.nin) return document.getElementById("onb-nin")?.focus();
    if (errors.card) return document.getElementById("onb-card")?.focus();
    if (Object.keys(errors).length) return;
    if (!needDetails) return go(3);
    if (!dob.ok) {
      setIdErr({ form: "Check your date of birth on the first step." });
      return;
    }
    setPending(true);
    const details = { nin: normaliseNin(nin), card_number: normaliseCardNumber(card), date_of_birth: dob.iso };
    const result = await saveIdentityDetails(details, detailsKeys.current.keyFor(details));
    setPending(false);
    detailsKeys.current.reset();
    if (result.ok) {
      setIdentity(result.data);
      setNin("");
      setCard("");
      toast.success("ID details saved");
      go(3);
      return;
    }
    const message = result.status === 422 ? result.message : SAVE_ERROR;
    setIdErr({ form: message });
    toast.error("Couldn't save your ID details", message);
  }

  // --- Step 3 ----------------------------------------------------------------------------------
  function continueIncome(event: React.FormEvent) {
    event.preventDefault();
    const errors = incomeErrors(income);
    setIncomeErr(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      document.getElementById(`onb-${first}`)?.focus();
      return;
    }
    go(4);
  }

  // --- Step 4 ----------------------------------------------------------------------------------
  const allConsents = consents.accurate && consents.terms && consents.identity && consents.credit;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (!allConsents) {
      setConsentErr(true);
      return;
    }
    // A draft from before, or a change since, is checked again.
    if (Object.keys(personalErrors(personal)).length) return go(1);
    if (Object.keys(incomeErrors(income)).length) return go(3);
    setPending(true);
    setSubmitError(null);
    try {
      if (!onboarded) {
        const body: OnboardingRequest = {
          full_name: personal.fullName.trim(),
          mobile_money_number: normaliseUgMobile(personal.phone)!,
          consents: {
            privacy_notice: true,
            credit_reference_check: true,
            marketing: false,
            accurate_information: true,
            identity_verification: true,
          },
          profile: {
            nationality: personal.nationality,
            district: personal.district.trim(),
            address: personal.address.trim(),
            employment_status: income.employmentStatus as Exclude<IncomeDetails["employmentStatus"], "">,
            occupation: income.occupation.trim(),
            employer: income.employer.trim() || null,
            income_source: income.incomeSource as Exclude<IncomeDetails["incomeSource"], "">,
            monthly_income: incomeDigits(income.monthlyIncome),
          },
        };
        const response = await fetch("/api/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!response.ok) {
          const detail = (await response.json().catch(() => ({}))) as { detail?: unknown };
          setSubmitError(response.status === 422 && typeof detail.detail === "string" ? detail.detail : SAVE_ERROR);
          return;
        }
        setOnboarded(true);
      }
      if (!identityLocked) {
        const result = await submitIdentity(submitKeys.current.keyFor("submit"));
        if (!result.ok) {
          setSubmitError(
            result.missing?.length ? `Add ${describeMissing(result.missing)} before you submit.` : result.message,
          );
          return;
        }
        setIdentity(result.data);
      }
      clearDraft();
      toast.success("Submitted for review", "We'll check your ID, usually within 1 working day.");
      // No router.refresh(): the setup layout would redirect a finished borrower before they see this.
      setDone(true);
    } catch {
      setSubmitError(SAVE_ERROR);
    } finally {
      setPending(false);
    }
  }

  // Every failed submit also shows as a toast; the alert above the button stays for reference.
  useEffect(() => {
    if (submitError) toast.error("Couldn't submit your details", submitError);
  }, [submitError]);

  const firstName = personal.fullName.trim().split(/\s+/)[0] ?? "";

  if (done) {
    return (
      <OnboardingShell step={4} done onStep={() => undefined}>
        <div className="flex flex-col items-start gap-[16px]">
          <span className="flex size-[64px] items-center justify-center rounded-full bg-[#22d172] text-white">
            <Icon name="check" size={34} />
          </span>
          <h1 ref={headingRef} tabIndex={-1} className="text-[36px] leading-[44px] font-extrabold tracking-[-1.1px] outline-none">
            You&apos;re all set{firstName ? `, ${firstName}` : ""}
          </h1>
          <p className="max-w-[640px] text-[18px] leading-[28px] text-[var(--onb-muted)]">
            We&apos;re checking your ID, usually within 1 working day, and you can apply while we check. Submitting does
            not mean your identity is verified or guarantee loan approval.
          </p>
          <div className="mt-4 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link href="/apply" className="onb-primary">
              Apply for a loan
            </Link>
            <Link href="/" className="onb-ghost border border-[var(--onb-line)]">
              Go to my dashboard
            </Link>
          </div>
        </div>
      </OnboardingShell>
    );
  }

  const continueButton = (
    <button type="submit" className="onb-primary" disabled={pending}>
      {pending ? "Saving…" : "Continue"}
      {pending ? <Spinner /> : <Icon name="arrow-right" size={18} />}
    </button>
  );
  const footer = (back: Step | null, primary: React.ReactNode) => (
    <StepFooter onBack={back ? () => go(back) : undefined} onSaveDraft={onSaveDraft} draftNote={draftNote} primary={primary} />
  );
  const setP = (key: keyof PersonalDetails) => (value: string) => setPersonal((current) => ({ ...current, [key]: value }));
  const setI =
    <K extends keyof IncomeDetails>(key: K) =>
    (value: IncomeDetails[K]) =>
      setIncome((current) => ({ ...current, [key]: value }));
  const dob = dateOfBirthIso(personal.dateOfBirth);
  const phone = normaliseUgMobile(personal.phone);

  return (
    <OnboardingShell step={step} onStep={(n) => go(n as Step)}>
      {step === 1 ? (
        <form noValidate onSubmit={continuePersonal} className="flex flex-col">
          <div className="flex flex-col gap-[32px]">
            <StepHeading
              step={1}
              large
              headingRef={headingRef}
              title="Let’s get to know you"
              lead="Provide your personal details as they appear on your official identification documents."
            />
            {email ? <p className="sr-only">Your email {email} is confirmed.</p> : null}
            <ProfilePhoto
              preview={photoPreview}
              uploaded={uploaded("profile_photo")}
              onUploaded={(view, preview) => {
                setIdentity(view);
                setPhotoPreview(preview || null);
              }}
            />
            <div className="flex flex-col gap-[24px]">
              <TextField
                id="onb-fullName"
                label="Full legal name"
                placeholder="Enter your full legal name"
                autoComplete="name"
                value={personal.fullName}
                onChange={setP("fullName")}
                error={personalErr.fullName}
              />
              <Row>
                <Field id="onb-dateOfBirth" label="Date of birth" error={personalErr.dateOfBirth}>
                  <div className="onb-input-wrap">
                    <input
                      id="onb-dateOfBirth"
                      inputMode="numeric"
                      autoComplete="bday"
                      placeholder="DD / MM / YYYY"
                      value={personal.dateOfBirth}
                      onChange={(e) => setP("dateOfBirth")(maskDate(e.target.value))}
                      aria-invalid={personalErr.dateOfBirth ? true : undefined}
                      aria-describedby={describedBy("onb-dateOfBirth", { error: personalErr.dateOfBirth })}
                    />
                    <Icon name="calendar-days" size={20} className="shrink-0 text-[#717171]" />
                  </div>
                </Field>
                <Field
                  id="onb-phone"
                  label="Phone number (+256)"
                  note="MTN MoMo or Airtel Money in your name. Your loan is sent here."
                  error={personalErr.phone}
                >
                  <div className="onb-input-wrap">
                    <span aria-hidden="true">+256</span>
                    <input
                      id="onb-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel-national"
                      placeholder="Enter phone number"
                      value={personal.phone}
                      onChange={(e) => setP("phone")(e.target.value)}
                      aria-invalid={personalErr.phone ? true : undefined}
                      aria-describedby={describedBy("onb-phone", { note: true, error: personalErr.phone })}
                    />
                  </div>
                </Field>
              </Row>
              <Row>
                <Field id="onb-nationality" label="Nationality" error={personalErr.nationality}>
                  <div className="onb-input-wrap">
                    <select
                      id="onb-nationality"
                      value={personal.nationality}
                      onChange={(e) => setP("nationality")(e.target.value)}
                      className={personal.nationality ? "" : "!text-[var(--onb-muted)]"}
                      aria-invalid={personalErr.nationality ? true : undefined}
                      aria-describedby={describedBy("onb-nationality", { error: personalErr.nationality })}
                    >
                      <option value="">Select nationality</option>
                      {NATIONALITIES.map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                    <Icon name="chevron-down" size={20} className="pointer-events-none shrink-0 text-[#717171]" />
                  </div>
                </Field>
                <Field id="onb-district" label="District of residence" error={personalErr.district}>
                  <div className="onb-input-wrap">
                    <input
                      id="onb-district"
                      list="onb-districts"
                      autoComplete="address-level2"
                      placeholder="Select district"
                      value={personal.district}
                      onChange={(e) => setP("district")(e.target.value)}
                      aria-invalid={personalErr.district ? true : undefined}
                      aria-describedby={describedBy("onb-district", { error: personalErr.district })}
                    />
                    <Icon name="chevron-down" size={20} className="pointer-events-none shrink-0 text-[#717171]" />
                    <datalist id="onb-districts">
                      {DISTRICTS.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>
                </Field>
              </Row>
              <TextField
                id="onb-address"
                label="Residential address (village, parish or area)"
                placeholder="Enter your village, parish or area"
                autoComplete="street-address"
                value={personal.address}
                onChange={setP("address")}
                error={personalErr.address}
                note="Use your current residential address in Uganda."
              />
            </div>
          </div>
          {footer(null, continueButton)}
        </form>
      ) : null}

      {step === 2 ? (
        <form noValidate onSubmit={continueIdentity} className="flex flex-col">
          <div className="flex flex-col gap-[32px]">
            <StepHeading
              step={2}
              headingRef={headingRef}
              title="Verify your identity"
              lead="Provide your National ID information to help us verify your identity securely."
            />
            <div className="flex items-start gap-[14px] rounded-[24px] border border-[var(--onb-notice-line)] p-[20px]">
              <span className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-[var(--onb-badge)] text-[var(--onb-accent)]">
                <Icon name="shield-check" size={20} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-[4px]">
                <p className="text-[14px] leading-[22px] font-bold">Your identity information stays private</p>
                <p className="text-[13px] leading-[20px] text-[var(--onb-muted)]">
                  We collect your ID details to confirm your identity and help prevent fraud. Verification is performed
                  through an authorized provider, using an authorized process, after your consent.
                </p>
              </div>
            </div>
            {identityLoadError ? (
              <p role="alert" className="text-[14px] text-danger">
                {identityLoadError}{" "}
                <button type="button" className="cursor-pointer font-bold underline" onClick={() => void loadIdentity()}>
                  Try again
                </button>
              </p>
            ) : null}
            {identityLocked ? (
              <p className="rounded-[12px] bg-[var(--onb-badge)] p-4 text-[14px]">
                Your ID is already {identity?.status === "verified" ? "verified" : "being checked"}. You can continue.
              </p>
            ) : (
              <>
                <div className="flex flex-col gap-[24px]">
                  <TextField
                    id="onb-nin"
                    label="National Identification Number (NIN)"
                    placeholder={detailsSaved ? `Saved: ${identity?.nin_masked}` : "Enter your NIN as shown on your National ID"}
                    autoComplete="off"
                    autoCapitalize="characters"
                    value={groupNin(normaliseNin(nin))}
                    onChange={setNin}
                    error={idErr.nin}
                  />
                  <TextField
                    id="onb-card"
                    label="National ID card number"
                    hint="The 9-digit card number printed on your National ID."
                    placeholder={detailsSaved ? `Saved: ${identity?.card_number_masked}` : "Enter card number"}
                    inputMode="numeric"
                    autoComplete="off"
                    value={card}
                    onChange={setCard}
                    error={idErr.card}
                  />
                </div>
                <div className="flex flex-col gap-[12px]">
                  <div className="flex flex-col gap-[24px] sm:flex-row">
                    <DropZone
                      kind="id_front"
                      title="Upload National ID — front"
                      caption="Required · Use a clear, complete image."
                      formats="JPG, PNG or WebP · Max 5 MB"
                      accept="image/*"
                      uploadedName={uploaded("id_front") ? nameOf("id_front") : null}
                      externalError={idErr.id_front}
                      onUploaded={onUploaded("id_front")}
                    />
                    <DropZone
                      kind="id_back"
                      title="Upload National ID — back"
                      caption="Required · Use a clear, complete image."
                      formats="JPG, PNG or WebP · Max 5 MB"
                      accept="image/*"
                      uploadedName={uploaded("id_back") ? nameOf("id_back") : null}
                      externalError={idErr.id_back}
                      onUploaded={onUploaded("id_back")}
                    />
                  </div>
                  <p className="onb-note">Keep all four corners visible. Avoid glare, blur or covering any information.</p>
                </div>
                <SelfieCheck
                  required={identity?.selfie_required ?? false}
                  uploadedName={uploaded("selfie") ? nameOf("selfie") : null}
                  error={idErr.selfie}
                  onUploaded={onUploaded("selfie")}
                />
              </>
            )}
            {idErr.form ? (
              <p role="alert" className="rounded-[12px] bg-danger-wash px-4 py-3 text-[14px] text-danger">
                {idErr.form}
              </p>
            ) : null}
          </div>
          {footer(1, continueButton)}
        </form>
      ) : null}

      {step === 3 ? (
        <form noValidate onSubmit={continueIncome} className="flex flex-col">
          <div className="flex flex-col gap-[32px]">
            <StepHeading
              step={3}
              headingRef={headingRef}
              title="Tell us about your income"
              lead="This information helps us assess your financial situation and future loan eligibility."
            />
            <div className="flex flex-col gap-[24px]">
              <fieldset aria-describedby={incomeErr.employmentStatus ? "onb-employmentStatus-error" : undefined}>
                <legend className="mb-[12px] text-[14px] leading-[22px] font-semibold">Employment status</legend>
                <div className="flex flex-wrap gap-[10px]">
                  {EMPLOYMENT_OPTIONS.map((option, index) => {
                    const on = income.employmentStatus === option.value;
                    return (
                      <label
                        key={option.value}
                        className={`onb-pill has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--focus)] ${on ? "onb-pill-on" : ""}`}
                      >
                        <input
                          id={index === 0 ? "onb-employmentStatus" : undefined}
                          type="radio"
                          name="employment"
                          value={option.value}
                          checked={on}
                          onChange={() => setI("employmentStatus")(option.value)}
                          className="sr-only"
                        />
                        {on ? <Icon name="check" size={16} /> : null}
                        {option.label}
                      </label>
                    );
                  })}
                </div>
                {incomeErr.employmentStatus ? (
                  <p id="onb-employmentStatus-error" className="mt-[8px] text-[13px] text-danger">
                    {incomeErr.employmentStatus}
                  </p>
                ) : null}
              </fieldset>
              <TextField
                id="onb-occupation"
                label="Occupation"
                placeholder="Enter your occupation"
                autoComplete="organization-title"
                value={income.occupation}
                onChange={setI("occupation")}
                error={incomeErr.occupation}
              />
              <TextField
                id="onb-employer"
                label="Employer or business name (where applicable)"
                placeholder="Enter employer or business name"
                autoComplete="organization"
                value={income.employer}
                onChange={setI("employer")}
                error={incomeErr.employer}
                note="Complete this if you are employed or self-employed."
              />
              <Row>
                <Field id="onb-incomeSource" label="Primary source of income" error={incomeErr.incomeSource}>
                  <div className="onb-input-wrap">
                    <select
                      id="onb-incomeSource"
                      value={income.incomeSource}
                      onChange={(e) => setI("incomeSource")(e.target.value as IncomeDetails["incomeSource"])}
                      className={income.incomeSource ? "" : "!text-[var(--onb-muted)]"}
                      aria-invalid={incomeErr.incomeSource ? true : undefined}
                      aria-describedby={describedBy("onb-incomeSource", { error: incomeErr.incomeSource })}
                    >
                      <option value="">Select source of income</option>
                      {INCOME_SOURCE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <Icon name="chevron-down" size={20} className="pointer-events-none shrink-0 text-[#717171]" />
                  </div>
                </Field>
                <Field id="onb-monthlyIncome" label="Estimated monthly income (UGX)" error={incomeErr.monthlyIncome}>
                  <div className="onb-input-wrap">
                    <span aria-hidden="true">UGX</span>
                    <input
                      id="onb-monthlyIncome"
                      inputMode="numeric"
                      placeholder="e.g. 1,200,000"
                      value={groupThousands(income.monthlyIncome)}
                      onChange={(e) => setI("monthlyIncome")(e.target.value)}
                      aria-invalid={incomeErr.monthlyIncome ? true : undefined}
                      aria-describedby={describedBy("onb-monthlyIncome", { error: incomeErr.monthlyIncome })}
                    />
                  </div>
                </Field>
              </Row>
              <DropZone
                kind="income_proof"
                title="Supporting document (when required)"
                caption="A payslip or other income evidence. Only upload when requested."
                formats="JPG, PNG or PDF · Max 5 MB"
                accept="image/*,application/pdf"
                height={176}
                uploadedName={uploaded("income_proof") ? nameOf("income_proof") : null}
                onUploaded={onUploaded("income_proof")}
              />
              <p className="onb-note">
                Provide your best estimate. Completing onboarding does not guarantee loan eligibility or approval.
              </p>
            </div>
          </div>
          {footer(2, continueButton)}
        </form>
      ) : null}

      {step === 4 ? (
        <form noValidate onSubmit={submit} className="flex flex-col">
          <div className="flex flex-col gap-[32px]">
            <StepHeading
              step={4}
              headingRef={headingRef}
              title="Review your information"
              lead="Check your details and make any changes before you submit. Please read and choose each consent below."
            />
            <div className="flex flex-col gap-[20px]">
              <ReviewCard title="Personal Information" onEdit={() => go(1)}>
                <div className="flex items-center gap-[16px]">
                  {photoPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
                    <img src={photoPreview} alt="" className="size-[64px] shrink-0 rounded-full object-cover" />
                  ) : (
                    <span className="flex size-[64px] shrink-0 items-center justify-center rounded-full bg-[var(--onb-avatar)] text-[var(--onb-muted)]">
                      <Icon name="user" size={28} />
                    </span>
                  )}
                  <div className="flex min-w-0 flex-col gap-[4px]">
                    <p className="text-[16px] leading-[24px] font-bold">{personal.fullName.trim()}</p>
                    <p className="onb-note">
                      Full legal name · {uploaded("profile_photo") ? "Profile picture added" : "No profile picture"}
                    </p>
                  </div>
                </div>
                <DetailRow>
                  <Detail label="Date of birth">{dob.ok ? formatDateOfBirth(dob.iso) : personal.dateOfBirth}</Detail>
                  <Detail label="Phone number (+256)">
                    {phone ? `+${phone.replace(/^(\d{3})(\d{3})(\d{3})(\d{3})$/, "$1 $2 $3 $4")}` : personal.phone}
                  </Detail>
                </DetailRow>
                <DetailRow>
                  <Detail label="Nationality">{personal.nationality}</Detail>
                  <Detail label="District of residence">{personal.district.trim()}</Detail>
                </DetailRow>
                <Detail label="Residential address (village, parish or area)">{personal.address.trim()}</Detail>
              </ReviewCard>
              <ReviewCard title="National ID Verification" onEdit={() => go(2)}>
                <DetailRow>
                  <Detail label="National Identification Number (NIN)">{identity?.nin_masked ?? "Not added"}</Detail>
                  <Detail label="National ID card number">{identity?.card_number_masked ?? "Not added"}</Detail>
                </DetailRow>
                <DetailRow>
                  <Detail label="National ID — front">{nameOf("id_front")}</Detail>
                  <Detail label="National ID — back">{nameOf("id_back")}</Detail>
                </DetailRow>
                <Detail label="Selfie or live identity verification (if required)">
                  {identity?.selfie_required
                    ? uploaded("selfie")
                      ? "Selfie added"
                      : "Required · Not added"
                    : "Not required for your account"}
                </Detail>
              </ReviewCard>
              <ReviewCard title="Employment & Income" onEdit={() => go(3)}>
                <DetailRow>
                  <Detail label="Employment status">
                    {EMPLOYMENT_OPTIONS.find((o) => o.value === income.employmentStatus)?.label}
                  </Detail>
                  <Detail label="Occupation">{income.occupation.trim()}</Detail>
                </DetailRow>
                <DetailRow>
                  <Detail label="Employer or business name">{income.employer.trim() || "Not given"}</Detail>
                  <Detail label="Primary source of income">
                    {INCOME_SOURCE_OPTIONS.find((o) => o.value === income.incomeSource)?.label}
                  </Detail>
                </DetailRow>
                <DetailRow>
                  <Detail label="Estimated monthly income (UGX)">UGX {groupThousands(income.monthlyIncome) || "0"}</Detail>
                  <Detail label="Supporting document (when required)">{nameOf("income_proof")}</Detail>
                </DetailRow>
              </ReviewCard>
            </div>

            <fieldset className="flex flex-col gap-[16px]">
              <legend className="mb-[16px] text-[18px] leading-[26px] font-bold">Your consent</legend>
              <p className="text-[13px] leading-[20px] text-[var(--onb-muted)]">
                Each choice is separate. Review and select all four before submitting.
              </p>
              <ConsentBox
                checked={consents.accurate}
                error={consentErr && !consents.accurate}
                onChange={(v) => setConsents((c) => ({ ...c, accurate: v }))}
              >
                I confirm that the information I provide is accurate and complete to the best of my knowledge.
              </ConsentBox>
              <ConsentBox
                checked={consents.terms}
                error={consentErr && !consents.terms}
                onChange={(v) => setConsents((c) => ({ ...c, terms: v }))}
              >
                I agree to the Terms &amp; Conditions and acknowledge the{" "}
                <a href="/legal/privacy" target="_blank" rel="noreferrer" className="text-[var(--onb-consent-link)] underline">
                  Privacy Notice
                </a>
                , including how my personal information is used.
              </ConsentBox>
              <ConsentBox
                checked={consents.identity}
                error={consentErr && !consents.identity}
                onChange={(v) => setConsents((c) => ({ ...c, identity: v }))}
              >
                I authorize identity verification through an authorized provider using an authorized process, including a
                selfie or live check if required.
              </ConsentBox>
              <ConsentBox
                checked={consents.credit}
                error={consentErr && !consents.credit}
                onChange={(v) => setConsents((c) => ({ ...c, credit: v }))}
              >
                I agree to a credit reference check when I apply for a loan, and to my repayments being reported.
              </ConsentBox>
              {consentErr && !allConsents ? (
                <p className="text-[13px] text-danger" role="alert">
                  Select all four to submit. Each one is needed to verify you and lend to you.
                </p>
              ) : null}
              <p className="text-[12px] leading-[19px] text-[var(--onb-muted)]">
                Submitting sends your information for review; it does not mean your identity is verified or guarantee loan
                approval.
              </p>
            </fieldset>
            {submitError ? (
              <p role="alert" className="rounded-[12px] bg-danger-wash px-4 py-3 text-[14px] text-danger">
                {submitError}
              </p>
            ) : null}
          </div>
          {footer(
            3,
            <button
              type="submit"
              className="onb-primary shadow-[0px_10px_15px_-3px_rgba(15,56,38,0.3),0px_4px_6px_-4px_rgba(15,56,38,0.3)]"
              disabled={pending}
            >
              {pending ? "Submitting…" : "Submit for Review"}
              {pending ? <Spinner /> : <Icon name="send" size={18} />}
            </button>,
          )}
        </form>
      ) : null}
    </OnboardingShell>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-[24px] sm:flex-row sm:items-start">{children}</div>;
}

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  note,
  ...input
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | null;
  hint?: string;
  note?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "id">) {
  return (
    <Field id={id} label={label} hint={hint} note={note} error={error}>
      <input
        id={id}
        className="onb-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, { hint, note, error })}
        {...input}
      />
    </Field>
  );
}

function SelfieCheck({
  required,
  uploadedName,
  error,
  onUploaded,
}: {
  required: boolean;
  uploadedName: string | null;
  error?: string;
  onUploaded: (view: IdentityView, name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="onb-card flex flex-col gap-[12px]">
      <div className="flex items-center gap-[12px]">
        <Icon name="scan-face" size={24} className="shrink-0 text-[var(--onb-accent)]" />
        <p className="flex-1 text-[14px] leading-[22px] font-bold">Selfie or live identity verification</p>
        <p className="text-[12px] text-[var(--onb-muted)]">{required ? "Required" : "If required"}</p>
      </div>
      <p className="text-[13px] leading-[20px] text-[var(--onb-muted)]">
        If required by the verification provider, you will be guided through a secure selfie or live check using their
        authorized process. This is separate from your profile picture.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[12px] text-[var(--onb-muted)]">
          {uploadedName
            ? "Selfie added"
            : required
              ? "Not started · Needed before you continue"
              : "Not started · Provider step, if requested"}
        </p>
        <button
          type="button"
          className="onb-pill disabled:cursor-not-allowed disabled:opacity-60"
          disabled={!required}
          onClick={() => setOpen(true)}
        >
          {required ? (uploadedName ? "Retake selfie" : "Start selfie") : "Start when required"}
        </button>
      </div>
      {required && (open || error || uploadedName) ? (
        <DropZone
          kind="selfie"
          title="Take a selfie"
          caption="Face the camera in good light. No hat, sunglasses or face covering."
          formats="JPG, PNG or WebP · Max 5 MB"
          accept="image/*"
          uploadedName={uploadedName}
          externalError={error}
          onUploaded={onUploaded}
        />
      ) : null}
    </div>
  );
}

function ReviewCard({ title, onEdit, children }: { title: string; onEdit: () => void; children: React.ReactNode }) {
  return (
    <section className="onb-card flex flex-col gap-[18px]" aria-label={title}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[18px] leading-[26px] font-bold">{title}</h2>
        <button
          type="button"
          onClick={onEdit}
          className="flex min-h-11 cursor-pointer items-center gap-[6px] text-[14px] text-[var(--onb-edit)] hover:underline"
        >
          <Icon name="pencil" size={14} className="text-[var(--onb-accent)]" />
          Edit<span className="sr-only"> {title}</span>
        </button>
      </div>
      {children}
    </section>
  );
}

function DetailRow({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col gap-[18px] sm:flex-row sm:gap-[24px]">{children}</div>;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[4px]">
      <p className="text-[12px] leading-[18px] text-[var(--onb-muted)]">{label}</p>
      <p className="text-[14px] leading-[21px] font-medium break-words">{children}</p>
    </div>
  );
}

function ConsentBox({
  checked,
  error,
  onChange,
  children,
}: {
  checked: boolean;
  error: boolean;
  onChange: (value: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-[12px] text-[13px] leading-[21px]">
      <input
        type="checkbox"
        className="onb-check"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-invalid={error ? true : undefined}
      />
      <span>{children}</span>
    </label>
  );
}
