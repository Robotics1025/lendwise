"use client";

import type { ApplicationView, IdentityStatus, ReasonCode } from "@lendwise/api-types";
import { CircleCheck, CircleX, RotateCw, ShieldAlert, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { DetailList } from "@/components/app/DetailLayout";
import { notify } from "@/components/app/notify";
import { statusStyle } from "@/components/app/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { submitDecision, type ApiResult, type DecisionBody } from "@/lib/client-api";
import { money } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { cn } from "@/lib/utils";

import { useMe } from "../shell/MeContext";
import { idCheckHref } from "./IdentityList";
import { celebrate } from "@/components/app/SuccessOverlay";

export const NOTE_MAX = 1000;
export const MAX_CODES = 4;

type Outcome = "approve" | "reject";

/** A problem that stays on screen until the next attempt (a toast alone could be missed). */
export type DecisionNotice =
  | { kind: "identity"; text: string; borrowerId: string }
  | { kind: "conflict"; text: string }
  | { kind: "error"; text: string; retry: boolean }
  | null;

export const OUTCOME_LABEL: Record<Outcome, string> = { approve: "Approve", reject: "Turn down" };

export function validateDecision(outcome: Outcome | null, codes: string[], note: string) {
  return {
    outcome: outcome ? null : "Choose Approve or Turn down.",
    codes: codes.length === 0 ? "Choose at least one reason." : codes.length > MAX_CODES ? `Choose at most ${MAX_CODES} reasons.` : null,
    note: note.trim().length > NOTE_MAX ? `Keep the note to ${NOTE_MAX} characters.` : null,
  };
}

/**
 * Records a decision on an open application. Kept from the original review screen: one
 * Idempotency-Key per confirmed payload, reused on retry after a network error or 5xx; a changed
 * payload gets a new key; a 409 re-fetches and shows what is current; a 422 shows the backend's
 * reason; the backend's 409 `identity_not_verified` explains itself and links to the ID check.
 */
export function DecisionForm({
  app,
  codes,
  identity,
  onDecided,
  refetch,
  onIdentityStale,
}: {
  app: ApplicationView;
  codes: ReasonCode[];
  identity: IdentityStatus | null;
  onDecided: (app: ApplicationView) => void;
  /** Re-fetches the application (after a 409) and shows whatever is current. */
  refetch: () => Promise<ApiResult<ApplicationView>>;
  /** The backend said identity is not verified: refresh the identity badge. */
  onIdentityStale: () => void;
}) {
  const me = useMe();
  const id = useId();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<ReturnType<typeof validateDecision> | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState<Attempt<DecisionBody> | null>(null);
  const [notice, setNotice] = useState<DecisionNotice>(null);
  const outcomeRef = useRef<HTMLButtonElement>(null);

  const options = codes.filter((c) => c.outcome === outcome);
  const full = selected.length >= MAX_CODES;
  const notVerified = identity !== null && identity !== "verified";

  function choose(next: Outcome) {
    // Reasons belong to one outcome; switching clears them so a turn-down reason never rides on an approval.
    if (next !== outcome) setSelected([]);
    setOutcome(next);
    setErrors(null);
  }

  function request() {
    const found = validateDecision(outcome, selected, note);
    const invalid = found.outcome || found.codes || found.note;
    setErrors(invalid ? found : null);
    if (invalid) {
      if (found.outcome) outcomeRef.current?.focus();
      return;
    }
    setConfirming(true);
  }

  const payload = (): DecisionBody => ({ outcome: outcome!, reason_codes: [...selected].sort(), note: note.trim() });

  async function send(current: Attempt<DecisionBody>) {
    setSubmitting(true);
    setNotice(null);
    const verb = current.payload.outcome === "approve" ? "approve" : "turn down";
    const result = await submitDecision(app.id, current.payload, current.idempotencyKey);
    setSubmitting(false);
    if (result.ok) {
      setAttempt(null);
      if (result.data.status === "rejected") notify.success("Application turned down", "The decision is recorded and the borrower is told why.");
      else celebrate({ title: "Loan approved", description: "The offer is ready. The borrower can accept it in the app and the money is then sent." });
      onDecided(result.data);
      return;
    }
    if (result.status === 409 && result.code === "identity_not_verified") {
      setAttempt(null);
      onIdentityStale();
      setNotice({ kind: "identity", borrowerId: app.borrower_id, text: result.detail ?? "The borrower's identity has not been verified, so this application can't be approved yet." });
      notify.error(`Couldn't ${verb} the application`, "The borrower's ID isn't verified yet.");
    } else if (result.status === 409) {
      // Someone (possibly us, earlier) already decided. Show the record, not an error.
      setAttempt(null);
      const fresh = await refetch();
      if (fresh.ok && fresh.data.decision) {
        const by = fresh.data.decision.actor_id;
        const text = by === me.id ? "You already recorded a decision on this application. It is shown below." : `This application was already decided${by ? ` by ${by}` : ""}. Your decision was not recorded.`;
        notify.info("Already decided", text);
        return;
      }
      setNotice({ kind: "conflict", text: result.detail ?? "The decision conflicted with the application's current state. Review it and try again." });
    } else if (isTransient(result.status)) {
      // Outcome unknown: keep the attempt so a retry reuses the same Idempotency-Key.
      setNotice({ kind: "error", retry: true, text: "The decision may not have been recorded because the service could not be reached. Retrying is safe: it will not record a second decision." });
      notify.error(`Couldn't ${verb} the application`, result);
    } else {
      setAttempt(null);
      const text =
        result.status === 422
          ? `The decision was refused: ${result.detail ?? "a business rule prevents it."}`
          : result.status === 401
            ? "Your session has ended. Sign in again, then retry."
            : result.status === 403
              ? "Your role does not allow deciding this application."
              : (result.detail ?? `The decision could not be recorded (${result.code}).`);
      setNotice({ kind: "error", retry: false, text });
      notify.error(`Couldn't ${verb} the application`, text);
    }
  }

  async function confirm() {
    const next = resolveAttempt(attempt, payload(), () => newIdempotencyKey("decision"));
    setAttempt(next);
    await send(next);
    setConfirming(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-semibold">
          <h2 id={`${id}-title`}>Decide</h2>
        </CardTitle>
        <CardDescription>Decisions are final. Your name, the outcome, the reasons and your note are recorded.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        {notice?.kind === "identity" ? (
          <Alert variant="destructive">
            <ShieldAlert aria-hidden="true" />
            <AlertTitle>Approval refused: identity not verified</AlertTitle>
            <AlertDescription className="grid gap-2">
              <p>{notice.text}</p>
              <Link href={idCheckHref(notice.borrowerId)} className="font-medium underline underline-offset-4">
                Open this borrower&apos;s ID check
              </Link>
            </AlertDescription>
          </Alert>
        ) : notice ? (
          <Alert variant={notice.kind === "conflict" ? "warning" : "destructive"}>
            <TriangleAlert aria-hidden="true" />
            <AlertDescription className="grid gap-3">
              <p>{notice.text}</p>
              {notice.kind === "error" && notice.retry && attempt ? (
                <Button variant="outline" size="sm" className="justify-self-start bg-card" disabled={submitting} onClick={() => void send(attempt)}>
                  <RotateCw aria-hidden="true" />
                  Retry recording decision
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Outcome</legend>
          <RadioGroup value={outcome ?? ""} onValueChange={(v) => choose(v as Outcome)} disabled={submitting} className="grid-cols-2" aria-describedby={errors?.outcome ? `${id}-outcome-error` : undefined}>
            {(["approve", "reject"] as const).map((o, i) => (
              <Label
                key={o}
                htmlFor={`${id}-${o}`}
                className={cn(
                  "min-h-12 cursor-pointer justify-center rounded-xl border-2 px-3 font-semibold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring",
                  outcome === o ? (o === "approve" ? "border-status-success bg-status-success-bg" : "border-status-danger bg-status-danger-bg") : "border-border",
                )}
              >
                <RadioGroupItem ref={i === 0 ? outcomeRef : undefined} id={`${id}-${o}`} value={o} className="sr-only" />
                {o === "approve" ? <CircleCheck aria-hidden="true" className="size-4 text-status-success" /> : <CircleX aria-hidden="true" className="size-4 text-status-danger" />}
                {OUTCOME_LABEL[o]}
              </Label>
            ))}
          </RadioGroup>
          {errors?.outcome ? (
            <p id={`${id}-outcome-error`} className="text-sm text-destructive">
              {errors.outcome}
            </p>
          ) : null}
        </fieldset>

        {outcome === "approve" && notVerified ? (
          <Alert variant="warning" role="note">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription>
              <p>
                The borrower&apos;s ID is <strong>{statusStyle("identity", identity!).label.toLowerCase()}</strong>. The lending service refuses approval until the ID check is verified.{" "}
                <Link href={idCheckHref(app.borrower_id)} className="font-medium underline underline-offset-4">
                  Open ID check
                </Link>
              </p>
            </AlertDescription>
          </Alert>
        ) : null}

        {outcome ? (
          <fieldset className="grid gap-2" aria-describedby={`${id}-codes-hint${errors?.codes ? ` ${id}-codes-error` : ""}`}>
            <legend className="text-sm font-medium">Reasons</legend>
            <p id={`${id}-codes-hint`} className="text-xs text-muted-foreground">
              Choose 1 to {MAX_CODES}. The borrower sees the borrower wording, never your note.
            </p>
            <ul className="grid gap-2">
              {options.map((code) => {
                const checked = selected.includes(code.code);
                const boxId = `${id}-code-${code.code}`;
                return (
                  <li key={code.code}>
                    <Label htmlFor={boxId} className={cn("cursor-pointer items-start rounded-xl border px-3 py-2.5 font-normal", checked ? "border-primary bg-accent" : "border-border")}>
                      <Checkbox
                        id={boxId}
                        checked={checked}
                        disabled={submitting || (!checked && full)}
                        onCheckedChange={() => setSelected(checked ? selected.filter((c) => c !== code.code) : [...selected, code.code])}
                        className="mt-0.5"
                      />
                      <span className="grid min-w-0 gap-0.5 leading-snug">
                        <span className="font-medium text-foreground">
                          <span className="font-mono">{code.code}</span> {code.label.replace(/_/g, " ")}
                        </span>
                        <span className="text-xs text-muted-foreground">Borrower sees: “{code.borrower_text}”</span>
                      </span>
                    </Label>
                  </li>
                );
              })}
            </ul>
            {errors?.codes ? (
              <p id={`${id}-codes-error`} className="text-sm text-destructive">
                {errors.codes}
              </p>
            ) : null}
          </fieldset>
        ) : null}

        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-note`}>Internal note</Label>
          <Textarea
            id={`${id}-note`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={submitting}
            maxLength={NOTE_MAX}
            rows={4}
            aria-invalid={errors?.note ? true : undefined}
            aria-describedby={`${id}-note-hint`}
          />
          <p id={`${id}-note-hint`} className="text-xs text-muted-foreground">
            Optional, never shown to the borrower. What you checked and why, up to {NOTE_MAX} characters.
          </p>
          {errors?.note ? <p className="text-sm text-destructive">{errors.note}</p> : null}
        </div>

        <Button
          variant={outcome === "reject" ? "destructive" : "default"}
          className={cn("w-full", outcome === "reject" && "bg-destructive text-white hover:bg-destructive/90 dark:text-brand-navy")}
          disabled={submitting}
          onClick={request}
        >
          {submitting ? "Recording…" : outcome ? `${OUTCOME_LABEL[outcome]}…` : "Record decision…"}
        </Button>
      </CardContent>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={outcome === "reject" ? "Turn down this application?" : "Approve this application?"}
        description="This decision is final. This is what will be recorded:"
        confirmLabel={outcome === "reject" ? "Turn down" : "Approve"}
        destructive={outcome === "reject"}
        busy={submitting}
        onConfirm={confirm}
      >
        <DetailList
          className="sm:grid-cols-1"
          items={[
            {
              label: "Application",
              value: (
                <>
                  <span className="font-mono">{app.id}</span> ({money(app.amount)})
                </>
              ),
            },
            { label: "Decided by", value: me.display_name ?? me.email ?? me.id },
            { label: "Outcome", value: outcome === "reject" ? "Turned down" : "Approved" },
            { label: "Reasons", value: <span className="font-mono">{[...selected].sort().join(", ")}</span> },
            { label: "Internal note", value: <span className="whitespace-pre-wrap">{note.trim() || "No note"}</span> },
          ]}
        />
      </ConfirmDialog>
    </Card>
  );
}
