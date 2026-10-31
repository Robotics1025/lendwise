"use client";

import { useState } from "react";

import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

import { Icon } from "../Icon";

export const STEPS = ["Personal Information", "National ID Verification", "Employment & Income", "Review & Consent"];

/**
 * The Figma "Personal onboarding" frame: a 320px sidebar with the four steps and "Need Help?",
 * and the content column. Below 1024px the sidebar becomes a short progress header.
 */
export function OnboardingShell({
  step,
  done,
  onStep,
  children,
}: {
  /** 1–4. */
  step: number;
  /** Everything submitted: every step shows as complete. */
  done?: boolean;
  /** Completed steps can be reopened. */
  onStep: (step: number) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[320px_1fr]">
      <aside
        aria-label="Onboarding steps"
        className="hidden border-r border-[var(--onb-sidebar-line)] bg-[var(--onb-sidebar)] p-[24px] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between"
      >
        <div className="flex flex-col gap-[48px]">
          <p className="text-[20px] font-semibold" style={{ fontFamily: "var(--font-inter)" }}>
            {BRAND.name}
          </p>
          <ol className="flex flex-col gap-[8px]">
            {STEPS.map((label, index) => (
              <StepItem
                key={label}
                number={index + 1}
                label={label}
                state={done || index + 1 < step ? "complete" : index + 1 === step ? "current" : "upcoming"}
                onOpen={!done && index + 1 < step ? () => onStep(index + 1) : undefined}
              />
            ))}
          </ol>
        </div>
        <Support />
      </aside>

      <div className="min-w-0">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--onb-line)] bg-[var(--onb-sidebar)] px-4 py-3 lg:hidden">
          <p className="text-[18px] font-semibold" style={{ fontFamily: "var(--font-inter)" }}>
            {BRAND.name}
          </p>
          <div className="flex gap-1.5" aria-hidden="true">
            {STEPS.map((label, index) => (
              <span
                key={label}
                className={`h-1.5 w-8 rounded-full ${done || index + 1 <= step ? "bg-[#22d172]" : "bg-[var(--onb-ring)]"}`}
              />
            ))}
          </div>
        </div>
        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[880px] px-4 pt-10 pb-12 outline-none sm:px-10 lg:pt-[64px] lg:pb-[48px]">
          {children}
        </main>
      </div>
    </div>
  );
}

function StepItem({
  number,
  label,
  state,
  onOpen,
}: {
  number: number;
  label: string;
  state: "complete" | "current" | "upcoming";
  onOpen?: () => void;
}) {
  const body = (
    <>
      {state === "upcoming" ? (
        <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full border border-[var(--onb-ring)] text-[14px] font-bold">
          {number}
        </span>
      ) : (
        <span className="flex size-[32px] shrink-0 items-center justify-center rounded-full bg-[#22d172] text-[14px] font-bold text-white shadow-[0px_0px_10px_0px_rgba(15,56,38,0.2)]">
          {state === "complete" ? <Icon name="check" size={18} /> : number}
        </span>
      )}
      <span className="flex min-w-0 flex-col gap-px text-left">
        <span
          className={`text-[14px] leading-[20px] ${state === "upcoming" ? "font-medium text-[var(--onb-muted)]" : "font-bold"}`}
        >
          {label}
        </span>
        {state === "upcoming" ? null : (
          <span
            className={`text-[12px] leading-[16px] ${state === "current" ? "text-[var(--onb-progress)]" : "text-[var(--onb-complete)]"}`}
          >
            {state === "complete" ? "Complete" : "In Progress"}
          </span>
        )}
      </span>
    </>
  );
  const shape = `flex w-full items-center gap-[16px] rounded-full px-[16px] py-[12px] ${
    state === "current" ? "bg-[var(--onb-active)]" : ""
  }`;
  return (
    <li aria-current={state === "current" ? "step" : undefined}>
      {onOpen ? (
        <button type="button" onClick={onOpen} className={`${shape} cursor-pointer hover:bg-black/[0.04] dark:hover:bg-white/5`}>
          {body}
        </button>
      ) : (
        <div className={shape}>{body}</div>
      )}
    </li>
  );
}

function Support() {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      {open ? (
        <ul id="onb-support" className="rounded-[16px] bg-[var(--onb-page)] p-4 text-[13px] leading-[20px] text-[var(--onb-muted)]">
          <li>Phone: {LEGAL.phone}</li>
          <li>WhatsApp: {LEGAL.whatsapp}</li>
          <li>Email: {LEGAL.email}</li>
        </ul>
      ) : null}
      <button
        type="button"
        aria-expanded={open}
        aria-controls="onb-support"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full cursor-pointer items-center gap-[12px] rounded-full bg-[var(--onb-support)] p-[16px] text-left"
      >
        <Icon name="headset" size={26} className="shrink-0 text-[var(--onb-muted)] dark:text-[#22d172]" />
        <span className="flex flex-col gap-[2px]">
          <span className="text-[14px] font-bold">Need Help?</span>
          <span className="text-[12px] text-[var(--onb-support-link)]">Contact support</span>
        </span>
      </button>
    </div>
  );
}

/** Small label, big heading, one-line explanation. */
export function StepHeading({
  step,
  title,
  lead,
  headingRef,
  large,
}: {
  step: number;
  title: string;
  lead: string;
  headingRef: React.Ref<HTMLHeadingElement>;
  large?: boolean;
}) {
  return (
    <div className="flex flex-col gap-[12px]">
      <p className="text-[12px] leading-[20px] font-semibold whitespace-pre-wrap text-[var(--onb-muted)]">
        {`${STEPS[step - 1]}  /  Step ${step} of 4`}
      </p>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className={`font-extrabold tracking-[-1.1px] outline-none ${
          large ? "text-[36px] leading-[44px] sm:text-[48px] sm:leading-[52px]" : "text-[30px] leading-[38px] sm:text-[36px] sm:leading-[44px]"
        }`}
      >
        {title}
      </h1>
      <p className="text-[16px] leading-[26px] text-[var(--onb-muted)] sm:text-[18px] sm:leading-[28px]">{lead}</p>
    </div>
  );
}

/** Footer: Back (or the privacy line on step 1), Save Draft and the forward button. */
export function StepFooter({
  onBack,
  onSaveDraft,
  draftNote,
  primary,
}: {
  onBack?: () => void;
  onSaveDraft: () => void;
  draftNote: string | null;
  primary: React.ReactNode;
}) {
  return (
    <div className="pt-[40px]">
      <div className="flex flex-col-reverse gap-4 sm:flex-row sm:items-center sm:justify-between">
        {onBack ? (
          <button type="button" className="onb-ghost" onClick={onBack}>
            Back
          </button>
        ) : (
          <p className="flex items-center gap-[6px] text-[12px] text-[var(--onb-muted)]">
            <Icon name="lock-keyhole" size={14} />
            Your details stay private
          </p>
        )}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:gap-[24px]">
          <button type="button" className="onb-ghost" onClick={onSaveDraft}>
            Save Draft
          </button>
          {primary}
        </div>
      </div>
      <p className="mt-2 text-right text-[12px] text-[var(--onb-muted)]" aria-live="polite">
        {draftNote ?? ""}
      </p>
    </div>
  );
}
