"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { internationalPhone, pinProblem, welcomeSeen } from "@/lib/auth/phone";
import { type ConfirmCode, isPhoneSignInConfigured, sendSmsCode } from "@/lib/firebase-client";
import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

import { AuthField } from "./AuthField";

const SEND_FAILED = "We couldn't send the SMS. Check the number and your connection, then try again.";

type PinStep = "enter" | "create" | "reset";

async function post(path: string, body: unknown): Promise<Response> {
  return fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

/** Sign-up and sign-in are the same: a phone number, its SMS code, then a PIN to enter or create. */
export function PhoneForm({ next }: { next: string }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [repeat, setRepeat] = useState("");
  const [nationalId, setNationalId] = useState("");
  const [confirm, setConfirm] = useState<ConfirmCode | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [pinStep, setPinStep] = useState<PinStep | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const recaptcha = useRef<HTMLDivElement>(null);
  const configured = isPhoneSignInConfigured();

  async function send() {
    const number = internationalPhone(phone);
    if (!number) return setProblem("Enter a Uganda mobile number like 0772123456.");
    try {
      const confirmCode = await sendSmsCode(number, recaptcha.current!);
      setConfirm(() => confirmCode);
    } catch {
      setProblem(SEND_FAILED);
    }
  }

  async function checkCode(confirmCode: ConfirmCode) {
    let token: string;
    try {
      token = await confirmCode(code.trim());
    } catch {
      return setProblem("That code is wrong or has expired.");
    }
    const response = await post("/api/auth/phone/status", { id_token: token });
    if (!response.ok) return setProblem("We couldn't sign you in just now. Please try again in a moment.");
    const { pin_set } = (await response.json()) as { pin_set: boolean };
    setIdToken(token);
    setPinStep(pin_set ? "enter" : "create");
  }

  async function finish(token: string, step: PinStep) {
    if (step !== "enter") {
      const weak = pinProblem(pin);
      if (weak) return setProblem(weak);
      if (step === "create" && pin !== repeat) return setProblem("Those PINs didn't match. Try again.");
    }
    const response =
      step === "reset"
        ? await post("/api/auth/phone/reset-pin", {
            id_token: token,
            pin,
            ...(nationalId.trim() ? { national_id: nationalId.trim() } : {}),
          })
        : await post("/api/auth/phone", { id_token: token, pin });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { detail?: string };
      setPin("");
      setProblem(body.detail ?? "We couldn't sign you in just now. Please try again in a moment.");
      return;
    }
    router.replace(welcomeSeen() ? next : "/welcome");
    router.refresh();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    setPending(true);
    try {
      if (idToken && pinStep) await finish(idToken, pinStep);
      else if (confirm) await checkCode(confirm);
      else await send();
    } catch {
      setProblem("Check your connection and try again.");
      toast.error("Sign-in failed", "Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      {pinStep ? (
        <>
          {pinStep === "reset" ? (
            <AuthField
              variant="figma"
              label="National ID number"
              hint="Needed if you have added your National ID."
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value)}
            />
          ) : null}
          <AuthField
            key={pinStep}
            variant="figma"
            label={pinStep === "enter" ? "Your 4-digit PIN" : "Choose a 4-digit PIN"}
            type="password"
            inputMode="numeric"
            autoComplete={pinStep === "enter" ? "current-password" : "new-password"}
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          {pinStep === "create" ? (
            <AuthField
              variant="figma"
              label="Enter the PIN again"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={4}
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
            />
          ) : null}
          {pinStep === "enter" ? (
            <button
              type="button"
              className="af-link self-end"
              onClick={() => {
                setPin("");
                setProblem(null);
                setPinStep("reset");
              }}
            >
              Forgot PIN?
            </button>
          ) : null}
        </>
      ) : confirm ? (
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
        <div role="alert" className="rounded-[10px] bg-danger-wash px-4 py-3 text-sm text-danger">
          {problem}
        </div>
      ) : null}
      {configured ? null : (
        <p role="alert" className="text-sm text-danger">
          SMS sign-in isn&apos;t set up on this server yet.
        </p>
      )}
      <button type="submit" className="af-primary mt-4 gap-2" disabled={pending || !configured}>
        {pending ? <Spinner /> : null}
        Continue
      </button>
      <div ref={recaptcha} />
    </form>
  );
}
