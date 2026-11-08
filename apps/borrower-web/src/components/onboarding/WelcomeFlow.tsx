"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { markWelcomeSeen } from "@/lib/auth/phone";

/** True or false for "in Uganda", null when the browser can't or won't say. */
export function locatedInUganda(): Promise<boolean | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve(coords.latitude >= -1.6 && coords.latitude <= 4.3 && coords.longitude >= 29.5 && coords.longitude <= 35.1),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 15_000 },
    );
  });
}

type Step = "welcome" | "location" | "outside";

/** Shown once after the first sign-in: a welcome, then the location check, then home. */
export function WelcomeFlow() {
  const router = useRouter();
  const [step, setStep] = useState<Step>("welcome");
  const [pending, setPending] = useState(false);

  function finish() {
    markWelcomeSeen();
    router.replace("/");
    router.refresh();
  }

  async function allow() {
    setPending(true);
    const inUganda = await locatedInUganda();
    setPending(false);
    if (inUganda === false) setStep("outside");
    else finish();
  }

  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-between gap-8 px-6 py-10 text-center">
      <p className="font-medium">✓ Phone registered</p>
      <h1 className="text-4xl font-bold">Welcome to LendWise</h1>
      {step === "welcome" ? (
        <button type="button" className="af-primary" onClick={() => setStep("location")}>
          Continue
        </button>
      ) : (
        <section role="dialog" aria-modal="true" aria-labelledby="location-title" className="flex flex-col gap-4 rounded-card bg-surface-raised p-6">
          <h2 id="location-title" className="text-2xl font-bold">
            {step === "outside" ? "You seem to be outside Uganda" : "Location permission"}
          </h2>
          <p>
            {step === "outside"
              ? "LendWise lends in Uganda only. You can look around, but you need to be in Uganda to borrow."
              : "LendWise operates in Uganda. To confirm you are in a supported area we need access to your location. You can revoke this permission at any time."}
          </p>
          <p className="text-sm text-text-muted">Checked in this browser only. We do not save your location.</p>
          <button type="button" className="af-primary" disabled={pending} onClick={step === "outside" ? finish : allow}>
            {step === "outside" ? "Continue" : "Allow"}
          </button>
        </section>
      )}
    </main>
  );
}
