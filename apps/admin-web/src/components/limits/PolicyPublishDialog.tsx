"use client";

import type { LimitPolicyView } from "@lendwise/api-types";
import { useRef, useState } from "react";

import { publishLimitPolicy } from "@/lib/client-api";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { isSeedPlaceholder } from "@/lib/limits";

import { ConfirmDialog } from "../ConfirmDialog";
import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";

/** Maker-checker publication of a limit policy; blocked for the author (the backend enforces it too). */
export function PolicyPublishDialog({ policy, open, onClose, onDone }: { policy: LimitPolicyView; open: boolean; onClose: () => void; onDone: (p: LimitPolicyView) => void }) {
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
      onDone(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(isTransient(result.status) ? "The service could not be reached. Publishing again is safe." : `Not published: ${result.detail ?? result.message}`);
  }

  return (
    <ConfirmDialog
      open={open}
      title={`Publish limit policy v${policy.version}`}
      confirmLabel="Publish policy"
      confirmDisabled={isAuthor}
      busy={busy}
      onConfirm={() => void publish()}
      onCancel={onClose}
    >
      <p className="mb-3">
        Publishing makes this the live policy and retires the current one. Borrowers on the ladder keep their level; new borrowers start at
        level {policy.start_level}.
      </p>
      <dl className="grid grid-cols-2 gap-3 rounded-button bg-surface-raised p-3">
        <div>
          <dt className="dl-label">Maker (author)</dt>
          <dd className="font-mono">{policy.author_id}</dd>
        </div>
        <div>
          <dt className="dl-label">Checker (you)</dt>
          <dd className="font-mono">{me.id}</dd>
        </div>
      </dl>
      {isSeedPlaceholder(policy) ? (
        <p className="notice-warning mt-3 flex gap-2">
          <Icon name="triangle-alert" size={18} className="mt-0.5 shrink-0 text-warning" />
          These are the placeholder seed values. Publish only once the client has approved them.
        </p>
      ) : null}
      {isAuthor ? (
        <p role="alert" className="alert-error mt-3 flex gap-2">
          <Icon name="lock" size={18} className="mt-0.5 shrink-0 text-danger" />
          Maker-checker: you drafted this version, so a different product approver must publish it.
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="alert-error mt-3">
          {problem}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
