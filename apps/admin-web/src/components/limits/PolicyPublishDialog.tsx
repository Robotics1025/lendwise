"use client";

import type { LimitPolicyView } from "@lendwise/api-types";
import { Lock, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { DetailList } from "@/components/app/DetailLayout";
import { Problem } from "@/components/settings/FormDialog";
import { useMe } from "@/components/shell/MeContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { publishLimitPolicy } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { isSeedPlaceholder } from "@/lib/limits";
import { celebrate } from "@/components/app/SuccessOverlay";

/** Maker-checker publication of a levels version (limits and prices); blocked for the author (the backend enforces it too). */
export function PolicyPublishDialog({ policy, onClose, onDone }: { policy: LimitPolicyView; onClose: () => void; onDone: (p: LimitPolicyView) => void }) {
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<{ version: number }> | null>(null);
  const isAuthor = policy.author_id === me.id;

  async function publish() {
    if (isAuthor) return;
    attempt.current = resolveAttempt(attempt.current, { version: policy.version }, () => newIdempotencyKey("limit-publish"));
    setBusy(true);
    setProblem(null);
    const result = await publishLimitPolicy(policy.version, attempt.current.idempotencyKey);
    setBusy(false);
    if (result.ok) {
      attempt.current = null;
      celebrate({ title: "Levels published", description: `Version ${result.data.version} is live. The previous version was retired.` });
      onDone(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(isTransient(result.status) ? "The service could not be reached. Publishing again is safe." : `Not published: ${result.detail ?? result.message}`);
  }

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={`Publish levels version ${policy.version}?`}
      description={`These limits and prices go live and replace the current ones. Customers keep their level; new customers start at level ${policy.start_level}. Loans already taken keep the price they were given.`}
      confirmLabel="Publish levels"
      confirmDisabled={isAuthor}
      busy={busy}
      onConfirm={publish}
    >
      <MakerChecker maker={policy.author_id} checker={me.id} />
      {isSeedPlaceholder(policy) ? (
        <Alert variant="warning" role="note">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription>These are the placeholder starting values. Publish them only once the client has approved them.</AlertDescription>
        </Alert>
      ) : null}
      {isAuthor ? (
        <Alert variant="destructive">
          <Lock aria-hidden="true" />
          <AlertDescription>Maker-checker: you drafted this version, so someone else must publish it.</AlertDescription>
        </Alert>
      ) : null}
      {problem ? <Problem>{problem}</Problem> : null}
    </ConfirmDialog>
  );
}

function MakerChecker({ maker, checker }: { maker: string; checker: string }) {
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
