"use client";

import { Lock, TriangleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { DetailList } from "@/components/app/DetailLayout";
import { notify } from "@/components/app/notify";
import { describedBy, Field, Problem } from "@/components/settings/FormDialog";
import { useMe } from "@/components/shell/MeContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { publishVersion, retireVersion } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { MONTHLY_CAP, aboveMonthlyCap, type VersionView } from "@/lib/products";

import { rateAboveCapMessage } from "./TermsForm";
import { celebrate } from "@/components/app/SuccessOverlay";

/** Maker and checker side by side, so the approver sees they are two different people. */
export function MakerChecker({ maker, checker }: { maker: string; checker: string }) {
  return (
    <DetailList
      className="grid-cols-2 rounded-xl bg-muted p-3"
      items={[
        { label: "Maker (author)", value: <span className="font-mono">{maker}</span> },
        { label: "Checker (you)", value: <span className="font-mono">{checker}</span> },
      ]}
    />
  );
}

/**
 * Maker-checker publication: the dialog shows the author(s) next to the approver (you) and blocks
 * confirmation when you edited the version. The backend enforces the same rule.
 */
export function PublishDialog({ version, onClose, onDone }: { version: VersionView; onClose: () => void; onDone: (v: VersionView) => void }) {
  const me = useMe();
  const id = useId();
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<{ reference: string }> | null>(null);
  const isAuthor = version.authors.includes(me.id);

  async function publish() {
    if (isAuthor || !reference.trim()) return;
    attempt.current = resolveAttempt(attempt.current, { reference: reference.trim() }, () => newIdempotencyKey("publish"));
    setBusy(true);
    setProblem(null);
    const result = await publishVersion(version.product_id, version.version, reference.trim(), attempt.current.idempotencyKey);
    setBusy(false);
    if (result.ok) {
      attempt.current = null;
      celebrate({ title: "Product published", description: `Version ${result.data.version} is open for applications.` });
      onDone(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(
      isTransient(result.status)
        ? "The service could not be reached. Publishing again is safe."
        : result.code === "rate_above_cap"
          ? rateAboveCapMessage(result.cap)
          : `Not published: ${result.detail ?? result.message}`,
    );
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={`Publish ${version.product_id} version ${version.version}?`}
      description="Customers see these terms at once: it opens this version for new applications and closes the previous one."
      confirmLabel="Publish version"
      confirmDisabled={isAuthor || !reference.trim()}
      busy={busy}
      onConfirm={publish}
    >
      <MakerChecker maker={version.authors.join(", ")} checker={me.id} />
      {isAuthor ? (
        <Alert variant="destructive">
          <Lock aria-hidden="true" />
          <AlertDescription>Maker-checker: you edited this version, so a different product approver must publish it.</AlertDescription>
        </Alert>
      ) : (
        <Field id={`${id}-ref`} label="Approval reference" hint="The credit committee or compliance sign-off for these terms.">
          <Input id={`${id}-ref`} aria-describedby={describedBy(`${id}-ref`, true)} value={reference} maxLength={200} onChange={(e) => setReference(e.target.value)} />
        </Field>
      )}
      {aboveMonthlyCap(version.terms.monthly_interest_rate) && !isAuthor ? (
        <Alert variant="warning" data-testid="publish-cap-warning" role="note">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>
            {version.terms.monthly_interest_rate}% a month is above the {MONTHLY_CAP}% money-lender cap. The lending service will refuse to publish it.
          </AlertDescription>
        </Alert>
      ) : null}
      {problem ? <Problem testId="publish-problem">{problem}</Problem> : null}
    </ConfirmDialog>
  );
}

/** Retire a published version: new applications stop; existing ones keep their terms. */
export function RetireDialog({ version, onClose, onDone }: { version: VersionView; onClose: () => void; onDone: (v: VersionView) => void }) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<{ reason: string }> | null>(null);

  async function retire() {
    if (!reason.trim()) return;
    attempt.current = resolveAttempt(attempt.current, { reason: reason.trim() }, () => newIdempotencyKey("retire"));
    setBusy(true);
    setProblem(null);
    const result = await retireVersion(version.product_id, version.version, reason.trim(), attempt.current.idempotencyKey);
    setBusy(false);
    if (result.ok) {
      attempt.current = null;
      notify.success("Version retired", `Version ${result.data.version} no longer takes new applications.`);
      onDone(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(isTransient(result.status) ? "The service could not be reached. Retiring again is safe." : `Not retired: ${result.detail ?? result.message}`);
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={`Retire ${version.product_id} version ${version.version}?`}
      description="New applications stop at once. Applications and loans already made keep the terms they were given."
      confirmLabel="Retire version"
      destructive
      confirmDisabled={!reason.trim()}
      busy={busy}
      onConfirm={retire}
    >
      <Field id={`${id}-reason`} label="Reason">
        <Textarea id={`${id}-reason`} rows={3} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {problem ? <Problem>{problem}</Problem> : null}
    </ConfirmDialog>
  );
}
