"use client";

import { useId, useRef, useState, type FormEvent } from "react";

import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

type Field = "name" | "phone" | "email";
type Values = Record<Field, string>;
type Errors = Partial<Record<Field, string>>;

const FIELDS: { field: Field; label: string; type: string; autoComplete: string; inputMode?: "tel" | "email" }[] = [
  { field: "name", label: "Your name", type: "text", autoComplete: "name" },
  { field: "phone", label: "Phone number", type: "tel", autoComplete: "tel", inputMode: "tel" },
  { field: "email", label: "Email address", type: "email", autoComplete: "email", inputMode: "email" },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Ugandan numbers: 0XXXXXXXXX or 256XXXXXXXXX (spaces, dashes and a leading + are allowed). */
export function isUgandanPhone(raw: string): boolean {
  if (!/^[+\d\s()-]+$/.test(raw.trim())) return false;
  const digits = raw.replace(/\D/g, "");
  return /^(?:0|256)\d{9}$/.test(digits);
}

export function validateContact(values: Values): Errors {
  const errors: Errors = {};
  if (values.name.trim().length < 2) errors.name = "Enter your name.";
  if (!values.phone.trim()) errors.phone = "Enter your phone number.";
  else if (!isUgandanPhone(values.phone)) errors.phone = "Enter a Ugandan phone number, like 0772 123 456.";
  if (!values.email.trim()) errors.email = "Enter your email address.";
  else if (!EMAIL_RE.test(values.email.trim())) errors.email = "Enter an email address like name@example.com.";
  return errors;
}

/** There is no contact endpoint in the backend, so the form hands over to the visitor's email app. */
export function buildContactMailto(values: Values, to: string = LEGAL.email): string {
  const subject = `Callback request from ${values.name.trim()}`;
  const body = [
    `Hello ${BRAND.name},`,
    "",
    "Please contact me about a loan.",
    "",
    `Name: ${values.name.trim()}`,
    `Phone: ${values.phone.trim()}`,
    `Email: ${values.email.trim()}`,
  ].join("\n");
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export type AboutContactProps = {
  /** id of the About block (nav links to #about). */
  aboutId?: string;
  /** id of the contact form card (help text and nav link to #contact). */
  contactId?: string;
  /** Called with the mailto URL instead of navigating (tests, analytics). */
  onSubmitMailto?: (href: string) => void;
};

/** About us with illustration and the contact form card (Figma 96:246, dark 236:7575). */
export function AboutContact({ aboutId = "about", contactId = "contact", onSubmitMailto }: AboutContactProps) {
  const baseId = useId();
  const [values, setValues] = useState<Values>({ name: "", phone: "", email: "" });
  const [errors, setErrors] = useState<Errors>({});
  const [sent, setSent] = useState(false);
  const refs = useRef<Partial<Record<Field, HTMLInputElement | null>>>({});

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validateContact(values);
    setErrors(found);
    const first = FIELDS.find(({ field }) => found[field]);
    if (first) {
      setSent(false);
      refs.current[first.field]?.focus();
      return;
    }
    const href = buildContactMailto(values);
    if (onSubmitMailto) onSubmitMailto(href);
    else window.location.href = href;
    setSent(true);
  }

  return (
    <section
      aria-labelledby={`${baseId}-about`}
      className="bg-[linear-gradient(108.5deg,rgba(214,212,255,0.6)_21.99%,rgba(225,224,255,0.41)_36.88%,rgba(240,239,255,0)_102.68%)] px-4 py-12 sm:px-8 lg:px-12 lg:py-[90px] xl:px-[125px] dark:bg-[#101f31] dark:bg-[linear-gradient(108.5deg,rgba(201,228,222,0.16)_21.99%,rgba(208,228,224,0.08)_36.88%,rgba(223,227,231,0)_102.68%)]"
    >
      <div className="mx-auto flex max-w-[1190px] flex-col items-center gap-12 lg:flex-row lg:justify-between">
        <div id={aboutId} className="flex w-full max-w-[455px] flex-col gap-[14px]">
          <h2
            id={`${baseId}-about`}
            className="text-[32px] leading-[1.4] font-bold tracking-[0.0125em] text-[#111d2c] sm:text-[40px] dark:text-[#eaf3f0]"
          >
            About us
          </h2>
          <div className="flex flex-col gap-[34px]">
            <img
              src="/figma/bottom/about-illustration.svg"
              alt=""
              width={367}
              height={370}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full max-w-[367px]"
            />
            <p className="text-lg tracking-[0.0075em] text-[#4a4a4a] sm:text-xl dark:text-[#eaf3f0]">
              {BRAND.name} is a licensed Ugandan money lender, not a bank. We offer personal, business and
              education loans paid to your mobile money, and we show every fee before you accept. Apply online
              when you are ready.
            </p>
          </div>
        </div>

        <div
          id={contactId}
          className="w-full max-w-[489px] rounded-3xl border border-[#e1e0ff] bg-surface px-5 py-8 sm:px-[47px] sm:py-[45px] dark:rounded-[21px] dark:border-transparent dark:bg-[#1b3146]"
        >
          <h2 className="sr-only">Ask us to contact you</h2>
          <form noValidate onSubmit={onSubmit} className="flex flex-col items-center gap-[28px]">
            {FIELDS.map(({ field, label, type, autoComplete, inputMode }) => {
              const inputId = `${baseId}-${field}`;
              const errorId = `${inputId}-error`;
              const error = errors[field];
              return (
                <div key={field} className="flex w-full flex-col gap-[7px]">
                  <label
                    htmlFor={inputId}
                    className="pl-0.5 text-base tracking-[0.03em] text-black dark:text-[#f0efff]"
                  >
                    {label}
                  </label>
                  <input
                    ref={(el) => {
                      refs.current[field] = el;
                    }}
                    id={inputId}
                    name={field}
                    type={type}
                    autoComplete={autoComplete}
                    inputMode={inputMode}
                    required
                    value={values[field]}
                    onChange={(e) => setValues((v) => ({ ...v, [field]: e.target.value }))}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className="h-[46px] w-full rounded-[20px] border border-[#756e6e] bg-transparent px-4 text-base text-text aria-[invalid=true]:border-danger dark:text-[#f0efff]"
                  />
                  {error && (
                    <p id={errorId} className="pl-0.5 text-sm font-medium text-danger">
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
            <button
              type="submit"
              className="min-h-12 cursor-pointer rounded-full border border-brand-mint bg-brand-mint px-9 py-3 text-xl leading-6 tracking-[0.025em] text-white uppercase hover:bg-brand-mint-hover dark:text-[#f0efff]"
            >
              Send
            </button>
            <p role="status" className="text-center text-sm text-text-muted empty:hidden">
              {sent ? `Your email app should open with your details for ${BRAND.name}. Press send there to reach us.` : ""}
            </p>
          </form>
        </div>
      </div>
    </section>
  );
}
