"use client";

import type { IdentityDecisionRequest, IdentityReview } from "@lendwise/api-types";
import { CalendarDays, CircleX, Eye, Hourglass, ImageIcon, Info, Lock, RotateCw, ShieldCheck, TriangleAlert, UserRound } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useState, type ReactNode } from "react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { DetailCard, DetailLayout, DetailList } from "@/components/app/DetailLayout";
import { ErrorState } from "@/components/app/ErrorState";
import { notify } from "@/components/app/notify";
import { StatCard } from "@/components/app/StatCard";
import { StatusBadge } from "@/components/app/StatusBadge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import { decideIdentity, getIdentityReview, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatIsoDate, waitingLabel } from "@/lib/format";
import { ageOn, CHECKLIST, REJECT_CODES, reasonLabel, VERIFY_CODE, type ChecklistId } from "@/lib/identity";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { can } from "@/lib/roles";
import { canReadCustomers } from "@/lib/servicing";
import { cn } from "@/lib/utils";

import { useMe } from "../shell/MeContext";
import { DetailSkeleton } from "./ApplicationDetail";
import { DocumentImage } from "./DocumentImage";
import { PersonAvatar } from "./parts";
import { celebrate } from "@/components/app/SuccessOverlay";
import { RecordTitle } from "@/lib/record-title";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; review: IdentityReview };
type Notice = { tone: "warning" | "error"; text: string; retry?: boolean } | null;
const NOTE_MAX = 1000;

/**
 * One ID check (ADR 0006): who the borrower says they are, their ID photos, and a checklist and
 * decision for officers. Auditors see the record read-only and never the photos.
 */
export function IdentityDetail({ accountId }: { accountId: string }) {
  const me = useMe();
  const canSeeImages = can(me.roles, "identityDocuments");
  const canDecide = can(me.roles, "decideIdentity");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [now] = useState(() => new Date());

  const fetchReview = useCallback(async () => {
    const result = await getIdentityReview(accountId);
    setLoad(result.ok ? { kind: "loaded", review: result.data } : { kind: "error", error: result });
    return result;
  }, [accountId]);

  useEffect(() => {
    void fetchReview();
  }, [fetchReview]);

  if (load.kind === "loading") return <DetailSkeleton />;
  if (load.kind === "error") {
    return (
      <DetailLayout back={{ href: "/requests?tab=id-checks", label: "Back to ID checks" }} title="ID check">
        <ErrorState error={load.error} onRetry={() => void fetchReview()} title="Couldn't load this ID check" />
      </DetailLayout>
    );
  }

  const r = load.review;
  const name = r.full_name ?? "this borrower";
  const age = ageOn(r.date_of_birth, now);
  const has = (kind: string) => r.documents.some((d) => d.kind === kind);
  const decided = r.status === "verified" || r.status === "rejected";

  return (
    <DetailLayout
      back={{ href: "/requests?tab=id-checks", label: "Back to ID checks" }}
      title={
        <span className="flex items-center gap-3">
          <RecordTitle title={r.full_name} />
          <PersonAvatar name={r.full_name} size="lg" />
          <span className="min-w-0 break-words">{r.full_name ?? r.account_id}</span>
        </span>
      }
      status={<StatusBadge kind="identity" status={r.status} />}
      meta={
        <>
          {r.submitted_at ? `Sent in ${formatDateTime(r.submitted_at)}` : "Not sent in yet"}
          {canReadCustomers(me.roles) ? (
            <>
              {" · "}
              <Link href={`/customers/${encodeURIComponent(r.account_id)}`} className="font-medium text-foreground underline-offset-4 hover:underline">
                Customer profile
              </Link>
            </>
          ) : null}
        </>
      }
    >
      <section aria-label="ID check figures" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Age" icon={UserRound} value={age === null ? "—" : `${age} years`} hint={r.date_of_birth ? `Born ${formatIsoDate(r.date_of_birth)}` : undefined} />
        <StatCard label="Photos" icon={ImageIcon} value={`${r.documents.length} of 3`} hint="ID front, back and selfie" />
        <StatCard label="Sent in" icon={CalendarDays} value={r.submitted_at ? formatIsoDate(r.submitted_at.slice(0, 10)) : "—"} />
        <StatCard
          label={decided ? "Decided" : "Waiting"}
          icon={Hourglass}
          value={decided ? formatIsoDate(r.decided_at?.slice(0, 10) ?? null) : waitingLabel(r.submitted_at, now)}
          hint={decided ? undefined : r.status === "pending" ? "Oldest are checked first" : undefined}
        />
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid min-w-0 gap-6">
          <DetailCard title="ID photos">
            {canSeeImages ? (
              <div className="grid gap-4 sm:grid-cols-3">
                {(["id_front", "id_back", "selfie"] as const).map((kind) => (
                  <DocumentImage key={kind} accountId={r.account_id} kind={kind} name={name} uploaded={has(kind)} />
                ))}
              </div>
            ) : (
              <Alert variant="info" role="note">
                <Lock aria-hidden="true" />
                <AlertDescription>ID photos are shown only to loan officers and credit managers. Auditors see the record without the photos.</AlertDescription>
              </Alert>
            )}
          </DetailCard>
          <DetailCard title="What the borrower entered">
            <DetailList
              items={[
                { label: "Full name", value: r.full_name ?? "—" },
                { label: "Email", value: <span className="break-all">{r.email ?? "—"}</span> },
                { label: "Mobile money number", value: <span className="font-mono">{r.mobile_money_number ?? "—"}</span> },
                { label: "NIN", value: <span className="font-mono">{r.nin ?? "—"}</span> },
                { label: "Card number", value: <span className="font-mono">{r.card_number ?? "—"}</span> },
                { label: "Date of birth", value: `${formatIsoDate(r.date_of_birth)}${age !== null ? ` (${age} years)` : ""}` },
                { label: "Account", value: <span className="font-mono text-xs">{r.account_id}</span> },
              ]}
            />
          </DetailCard>
        </div>

        <aside aria-label="Decision" className="grid gap-4 lg:sticky lg:top-20">
          {decided ? <OutcomeCard review={r} /> : null}
          {r.status === "pending" && canDecide ? (
            <IdentityDecision
              review={r}
              canSeeImages={canSeeImages}
              onDone={(next) => setLoad({ kind: "loaded", review: next })}
              refetch={fetchReview}
            />
          ) : null}
          {r.status === "pending" && !canDecide ? (
            <Alert variant="info" role="note">
              <Eye aria-hidden="true" />
              <AlertDescription>Read-only: your role can view ID checks but not decide them.</AlertDescription>
            </Alert>
          ) : null}
          {r.status === "in_progress" || r.status === "not_started" ? (
            <Alert variant="info" role="note">
              <Info aria-hidden="true" />
              <AlertDescription>The borrower hasn&apos;t sent their ID yet. It appears under To check once they do.</AlertDescription>
            </Alert>
          ) : null}
        </aside>
      </div>
    </DetailLayout>
  );
}

function OutcomeCard({ review: r }: { review: IdentityReview }) {
  const verified = r.status === "verified";
  return (
    <Card className={cn("border-l-4", verified ? "border-l-status-success" : "border-l-status-danger")}>
      <CardContent className="grid gap-4">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {verified ? <ShieldCheck aria-hidden="true" className="size-5 text-status-success" /> : <CircleX aria-hidden="true" className="size-5 text-status-danger" />}
          {verified ? "Identity verified" : "Identity rejected"}
        </h2>
        <DetailList
          className="sm:grid-cols-1"
          items={[
            { label: "Decided by", value: <span className="font-mono">{r.decided_by ?? "—"}</span> },
            { label: "Decided at", value: formatDateTime(r.decided_at) },
            {
              label: "Reason",
              value: (
                <>
                  <span className="font-mono">{r.reason_code ?? "—"}</span> {reasonLabel(r.reason_code)}
                </>
              ),
            },
            { label: "Internal note", value: r.note ? <span className="whitespace-pre-wrap">{r.note}</span> : <span className="text-muted-foreground">No note</span> },
          ]}
        />
        {!verified ? <p className="text-sm text-muted-foreground">The borrower can correct their details and send them again; the check then comes back to To check.</p> : null}
      </CardContent>
    </Card>
  );
}

function IdentityDecision({
  review,
  canSeeImages,
  onDone,
  refetch,
}: {
  review: IdentityReview;
  canSeeImages: boolean;
  onDone: (review: IdentityReview) => void;
  refetch: () => Promise<{ ok: true; data: IdentityReview } | ApiFailure>;
}) {
  const me = useMe();
  const id = useId();
  const [now] = useState(() => new Date());
  const hasSelfie = review.documents.some((d) => d.kind === "selfie");
  const applicable = CHECKLIST.filter((c) => c.id !== "photo" || hasSelfie);
  const [checked, setChecked] = useState<Set<ChecklistId>>(new Set());
  const [outcome, setOutcome] = useState<"verify" | "reject" | null>(null);
  const [rejectCode, setRejectCode] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState<Attempt<IdentityDecisionRequest> | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const allChecked = applicable.every((c) => checked.has(c.id));
  const firstFailed = applicable.find((c) => !checked.has(c.id));
  const age = ageOn(review.date_of_birth, now);

  const values: Record<ChecklistId, ReactNode> = {
    name: review.full_name ?? "—",
    numbers: (
      <span className="font-mono">
        NIN {review.nin ?? "—"}, card {review.card_number ?? "—"}
      </span>
    ),
    dob: `${formatIsoDate(review.date_of_birth)}${age !== null ? ` (${age})` : ""}`,
    photo: hasSelfie ? "Compare the ID photo with the selfie" : "No selfie uploaded",
    condition: "Look at both sides of the card",
  };

  function request() {
    if (!outcome) return setError("Choose Verify or Reject.");
    if (outcome === "verify" && !allChecked) return setError("Tick every check before verifying. If something doesn't match, reject instead.");
    if (outcome === "reject" && !rejectCode) return setError("Choose the reason for rejecting.");
    if (note.trim().length > NOTE_MAX) return setError(`Keep the note to ${NOTE_MAX} characters.`);
    setError(null);
    setConfirming(true);
  }

  async function send(current: Attempt<IdentityDecisionRequest>) {
    setSubmitting(true);
    setNotice(null);
    const verb = current.payload.outcome === "verify" ? "verify" : "reject";
    const result = await decideIdentity(review.account_id, current.payload, current.idempotencyKey);
    setSubmitting(false);
    if (result.ok) {
      setAttempt(null);
      if (result.data.status === "verified") celebrate({ title: "Identity verified", description: "The borrower can now be offered loans." });
      else notify.success("Identity rejected", "The borrower sees the reason and can send their ID again.");
      onDone(result.data);
    } else if (result.status === 409) {
      setAttempt(null);
      const fresh = await refetch();
      if (fresh.ok && fresh.data.status !== "pending") {
        notify.info("Already decided", `This ID check was already decided${fresh.data.decided_by ? ` by ${fresh.data.decided_by}` : ""}. Your decision was not recorded.`);
      } else setNotice({ tone: "error", text: result.detail ?? "This ID check is no longer waiting for a decision." });
    } else if (isTransient(result.status)) {
      setNotice({ tone: "error", retry: true, text: "The decision may not have been recorded because the service could not be reached. Retrying is safe: it will not record a second decision." });
      notify.error(`Couldn't ${verb} the ID`, result);
    } else {
      setAttempt(null);
      const text = result.status === 422 ? `The decision was refused: ${result.detail ?? "a rule prevents it."}` : result.status === 403 ? "Your role does not allow deciding ID checks." : result.message;
      setNotice({ tone: "error", text });
      notify.error(`Couldn't ${verb} the ID`, text);
    }
  }

  async function confirm() {
    const payload: IdentityDecisionRequest = { outcome: outcome!, reason_code: outcome === "verify" ? VERIFY_CODE : rejectCode!, note: note.trim() };
    const next = resolveAttempt(attempt, payload, () => newIdempotencyKey("identity"));
    setAttempt(next);
    await send(next);
    setConfirming(false);
  }

  const toggle = (c: ChecklistId) =>
    setChecked((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-semibold">
          <h2>Check and decide</h2>
        </CardTitle>
        <CardDescription>Compare what the borrower entered with {canSeeImages ? "the photos" : "the ID"}. Tick each line that matches.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        {notice ? (
          <Alert variant="destructive">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription className="grid gap-3">
              <p>{notice.text}</p>
              {notice.retry && attempt ? (
                <Button variant="outline" size="sm" className="justify-self-start bg-card" disabled={submitting} onClick={() => void send(attempt)}>
                  <RotateCw aria-hidden="true" />
                  Retry recording decision
                </Button>
              ) : null}
            </AlertDescription>
          </Alert>
        ) : null}

        <ul className="grid gap-2" aria-label="Checklist">
          {CHECKLIST.map((c) => {
            const na = c.id === "photo" && !hasSelfie;
            const boxId = `${id}-check-${c.id}`;
            return (
              <li key={c.id}>
                <Label htmlFor={na ? undefined : boxId} className={cn("items-start rounded-xl border px-3 py-2.5 font-normal", na ? "border-dashed border-border" : "cursor-pointer", checked.has(c.id) ? "border-primary bg-accent" : "border-border")}>
                  {na ? null : <Checkbox id={boxId} checked={checked.has(c.id)} onCheckedChange={() => toggle(c.id)} disabled={submitting} aria-label={`${c.label}: matches`} className="mt-0.5" />}
                  <span className="grid min-w-0 gap-0.5 leading-snug">
                    <span className="font-medium text-foreground">{c.label}</span>
                    <span className="text-xs text-muted-foreground">{na ? "Not applicable: no selfie" : values[c.id]}</span>
                  </span>
                </Label>
              </li>
            );
          })}
        </ul>

        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">Outcome</legend>
          <RadioGroup
            value={outcome ?? ""}
            disabled={submitting}
            className="grid-cols-2"
            onValueChange={(v) => {
              const o = v as "verify" | "reject";
              setOutcome(o);
              setError(null);
              if (o === "reject" && !rejectCode && firstFailed) setRejectCode(firstFailed.rejectCode);
            }}
          >
            {(["verify", "reject"] as const).map((o) => (
              <Label
                key={o}
                htmlFor={`${id}-${o}`}
                className={cn(
                  "min-h-12 cursor-pointer justify-center rounded-xl border-2 px-3 font-semibold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring",
                  outcome === o ? (o === "verify" ? "border-status-success bg-status-success-bg" : "border-status-danger bg-status-danger-bg") : "border-border",
                )}
              >
                <RadioGroupItem id={`${id}-${o}`} value={o} className="sr-only" />
                {o === "verify" ? <ShieldCheck aria-hidden="true" className="size-4 text-status-success" /> : <CircleX aria-hidden="true" className="size-4 text-status-danger" />}
                {o === "verify" ? "Verify" : "Reject"}
              </Label>
            ))}
          </RadioGroup>
        </fieldset>

        {outcome === "verify" && !allChecked ? (
          <p className="text-sm text-status-warning">{applicable.filter((c) => !checked.has(c.id)).length} check(s) still unticked.</p>
        ) : null}

        {outcome === "reject" ? (
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">Reason for rejecting</legend>
            <p className="text-xs text-muted-foreground">The borrower sees the matching message, never your note.</p>
            <RadioGroup value={rejectCode ?? ""} onValueChange={setRejectCode} disabled={submitting}>
              {REJECT_CODES.map((c) => (
                <Label
                  key={c.code}
                  htmlFor={`${id}-reason-${c.code}`}
                  className={cn("cursor-pointer items-start rounded-xl border px-3 py-2.5 font-normal", rejectCode === c.code ? "border-status-danger bg-status-danger-bg" : "border-border")}
                >
                  <RadioGroupItem id={`${id}-reason-${c.code}`} value={c.code} className="mt-0.5" />
                  <span className="grid min-w-0 gap-0.5 leading-snug">
                    <span className="font-medium text-foreground">{c.label}</span>
                    <span className="text-xs text-muted-foreground">{c.hint}</span>
                  </span>
                </Label>
              ))}
            </RadioGroup>
          </fieldset>
        ) : null}

        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-note`}>Internal note</Label>
          <Textarea id={`${id}-note`} rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} disabled={submitting} aria-describedby={`${id}-note-hint`} />
          <p id={`${id}-note-hint`} className="text-xs text-muted-foreground">
            Optional, never shown to the borrower.
          </p>
        </div>

        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <Button
          variant={outcome === "reject" ? "destructive" : "default"}
          className={cn("w-full", outcome === "reject" && "bg-destructive text-white hover:bg-destructive/90 dark:text-brand-navy")}
          onClick={request}
          disabled={submitting}
        >
          {submitting ? "Recording…" : outcome === "reject" ? "Reject…" : outcome === "verify" ? "Verify…" : "Record decision…"}
        </Button>
      </CardContent>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={outcome === "reject" ? "Reject this ID?" : "Verify this ID?"}
        description={outcome === "reject" ? "The borrower sees the reason and can send their ID again." : "Their applications can then be approved."}
        confirmLabel={outcome === "reject" ? "Reject ID" : "Verify ID"}
        destructive={outcome === "reject"}
        busy={submitting}
        onConfirm={confirm}
      >
        <DetailList
          className="sm:grid-cols-1"
          items={[
            { label: "Borrower", value: `${review.full_name ?? review.account_id} (${review.nin ?? "no NIN"})` },
            { label: "Outcome", value: outcome === "reject" ? "Reject" : "Verify" },
            {
              label: "Reason",
              value: (
                <>
                  <span className="font-mono">{outcome === "reject" ? rejectCode : VERIFY_CODE}</span> {reasonLabel(outcome === "reject" ? rejectCode : VERIFY_CODE)}
                </>
              ),
            },
            { label: "Decided by", value: me.display_name ?? me.email ?? me.id },
            { label: "Internal note", value: <span className="whitespace-pre-wrap">{note.trim() || "No note"}</span> },
          ]}
        />
      </ConfirmDialog>
    </Card>
  );
}
