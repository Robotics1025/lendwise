"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { internationalPhone, welcomeSeen } from "@/lib/auth/phone";
import { type ConfirmCode, isPhoneSignInConfigured, sendSmsCode } from "@/lib/firebase-client";
import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

import { AuthField } from "./AuthField";

const SEND_FAILED = "We couldn't send the SMS. Check the number and your connection, then try again.";

/** Sign-up and sign-in are the same: a phone number, then the code sent to it by SMS. */
export function PhoneForm({ next }: { next: string }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState<ConfirmCode | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const recaptcha = useRef<HTMLDivElement>(null);
  const configured = isPhoneSignInConfigured();

  async function send() {
    const number = internationalPhone(phone);
    if (!number) return setProblem("Enter a Uganda mobile number like 0772123456.");
    setPending(true);
    try {
      const confirmCode = await sendSmsCode(number, recaptcha.current!);
      setConfirm(() => confirmCode);
    } catch {
      setProblem(SEND_FAILED);
    } finally {
      setPending(false);
    }
  }

  async function signIn(confirmCode: ConfirmCode) {
    setPending(true);
    try {
      let idToken: string;
      try {
        idToken = await confirmCode(code.trim());
      } catch {
        return setProblem("That code is wrong or has expired.");
      }
      const response = await fetch("/api/auth/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_token: idToken }),
      });
      if (!response.ok) {
        setProblem("We couldn't sign you in just now. Please try again in a moment.");
        toast.error("Sign-in failed", "Please try again in a moment.");
        return;
      }
      router.replace(welcomeSeen() ? next : "/welcome");
      router.refresh();
    } catch {
      setProblem("Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    void (confirm ? signIn(confirm) : send());
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col">
      {confirm ? (
        <AuthField
          key="code"
          variant="figma"
          label="SMS code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          hint={`We sent it to ${phone.trim()}.`}
        />
      ) : (
        <AuthField
          key="phone"
          variant="figma"
          label="Phone number"
          type="tel"
          name="phone"
          autoComplete="tel"
          inputMode="tel"
          placeholder="0772123456"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      )}
      {problem ? (
        <div role="alert" className="mt-5 rounded-[10px] bg-danger-wash px-4 py-3 text-sm text-danger">
          {problem}
        </div>
      ) : null}
      {configured ? null : (
        <p role="alert" className="mt-5 text-sm text-danger">
          SMS sign-in isn&apos;t set up on this server yet.
        </p>
      )}
      <button type="submit" className="af-primary mt-8 gap-2" disabled={pending || !configured}>
        {pending ? <Spinner /> : null}
        Continue
      </button>
      <div ref={recaptcha} />
    </form>
  );
}
