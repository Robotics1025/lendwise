"use client";
/* eslint-disable @next/next/no-img-element -- static SVG marks from the design */

import type { Me } from "@lendwise/api-types";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { getGoogleIdToken, isGoogleConfigured } from "@/lib/firebase-client";
import { toast } from "@/lib/toast";

import { Spinner } from "../Spinner";

/**
 * The design's Apple and Google buttons, side by side. Google signs in through Firebase. Apple
 * sign-in isn't built yet, so its button explains that instead of failing silently.
 */
export function SocialButtons({ next }: { next: string }) {
  const router = useRouter();
  const hintId = useId();
  const configured = isGoogleConfigured();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appleNote, setAppleNote] = useState(false);

  async function signInWithGoogle() {
    setError(null);
    setAppleNote(false);
    setPending(true);
    try {
      let idToken: string;
      try {
        idToken = await getGoogleIdToken();
      } catch (err) {
        const code = (err as { code?: string }).code ?? "";
        // Closing the popup is a choice, not an error.
        if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
          setError("Google sign-in didn't work. Please try again, or use your email.");
          toast.error("Google sign-in failed", "Please try again, or use your email.");
        }
        return;
      }
      const response = await fetch("/api/auth/google", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id_token: idToken }),
      });
      if (!response.ok) {
        setError("We couldn't sign you in with Google. Please try again, or use your email.");
        toast.error("Google sign-in failed", "We couldn't sign you in. Please try again, or use your email.");
        return;
      }
      const { me } = (await response.json()) as { me: Me };
      toast.success("Signed in with Google", me.onboarding_completed ? "Welcome back." : "Let's finish setting up your account.");
      router.replace(me.onboarding_completed ? next : "/onboarding");
      router.refresh();
    } catch {
      setError("We couldn't sign you in with Google. Please try again, or use your email.");
      toast.error("Google sign-in failed", "Check your connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <div className="grid grid-cols-[154fr_164fr] gap-[9px]">
        <button
          type="button"
          className="af-social"
          aria-label="Continue with Apple"
          onClick={() => {
            setError(null);
            setAppleNote(true);
          }}
        >
          <img src="/auth/apple.svg" alt="" width={17} height={21} className="dark:invert" />
          Apple
        </button>
        <button
          type="button"
          onClick={signInWithGoogle}
          disabled={!configured || pending}
          aria-label={pending ? "Connecting to Google…" : "Continue with Google"}
          aria-describedby={configured ? undefined : hintId}
          title={configured ? undefined : "Google sign-in isn't set up yet"}
          className="af-social"
        >
          {pending ? <Spinner size={22} /> : <img src="/auth/google.svg" alt="" width={25} height={24} />}
          {pending ? "Connecting…" : "Google"}
        </button>
      </div>
      <div aria-live="polite">
        {appleNote ? (
          <p className="mt-2 text-center text-xs text-[var(--af-muted)]">
            Apple sign-in isn&apos;t available yet. Use Google or your email.
          </p>
        ) : null}
      </div>
      {configured ? null : (
        <p id={hintId} className="mt-2 text-center text-xs text-[var(--af-muted)]">
          Google sign-in isn&apos;t set up yet. Use your email for now.
        </p>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
