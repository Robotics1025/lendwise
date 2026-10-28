"use client";

import type { ApplicationView } from "@lendwise/api-types";
import { useId, useRef, useState } from "react";

import { assignApplication, type ApiFailure } from "@/lib/client-api";
import { isTransient, newIdempotencyKey } from "@/lib/idempotency";
import { can } from "@/lib/roles";

import { Icon } from "../Icon";
import { Modal } from "../Modal";
import { useMe } from "../shell/MeContext";

const STAFF_ID = /^[A-Za-z0-9_.:@-]{1,128}$/;

interface Props {
  open: boolean;
  applicationIds: string[];
  onClose: () => void;
  /** Called with every application the backend returned, after all calls finish. */
  onAssigned: (updated: ApplicationView[]) => void;
}

/**
 * Assign one or more applications. Loan officers can only take work themselves; credit managers
 * can also assign to another staff member by id. One POST per application, each with its own
 * Idempotency-Key; retrying a failed one reuses that application's key.
 */
export function AssignDialog({ open, applicationIds, onClose, onAssigned }: Props) {
  const me = useMe();
  const anyone = can(me.roles, "assignAnyone");
  const [target, setTarget] = useState<"me" | "other">("me");
  const [other, setOther] = useState("");
  const [otherError, setOtherError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<{ id: string; error: ApiFailure }[]>([]);
  const keys = useRef(new Map<string, string>());
  const otherRef = useRef<HTMLInputElement>(null);
  const otherId = useId();

  const pending = failures.length > 0 ? failures.map((f) => f.id) : applicationIds;

  async function run() {
    const assignee = target === "me" ? me.id : other.trim();
    if (target === "other" && !STAFF_ID.test(assignee)) {
      setOtherError("Enter the staff member's id (letters, digits and . _ : @ -).");
      otherRef.current?.focus();
      return;
    }
    setOtherError(null);
    setBusy(true);
    const updated: ApplicationView[] = [];
    const failed: { id: string; error: ApiFailure }[] = [];
    for (const id of pending) {
      const slot = `${id}:${assignee}`;
      const key = keys.current.get(slot) ?? newIdempotencyKey("assign");
      keys.current.set(slot, key);
      const result = await assignApplication(id, assignee, key);
      if (result.ok) {
        updated.push(result.data);
        keys.current.delete(slot);
      } else {
        failed.push({ id, error: result });
        if (!isTransient(result.status)) keys.current.delete(slot);
      }
    }
    setBusy(false);
    setFailures(failed);
    if (updated.length > 0) onAssigned(updated);
    if (failed.length === 0) close();
  }

  function close() {
    setFailures([]);
    setTarget("me");
    setOther("");
    setOtherError(null);
    onClose();
  }

  const count = pending.length;
  return (
    <Modal
      open={open}
      onClose={close}
      title={count === 1 ? "Assign application" : `Assign ${count} applications`}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={close}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void run()} disabled={busy}>
            {busy ? "Assigning…" : failures.length > 0 ? "Retry failed" : "Assign"}
          </button>
        </>
      }
    >
      <fieldset className="space-y-2">
        <legend className="label mb-2">Assign to</legend>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-button border border-line px-3">
          <input type="radio" name="assign-target" checked={target === "me"} onChange={() => setTarget("me")} className="size-4 accent-[var(--color-brand-green-text)]" />
          <span>Me ({me.display_name ?? me.email ?? me.id})</span>
        </label>
        {anyone ? (
          <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-button border border-line px-3">
            <input type="radio" name="assign-target" checked={target === "other"} onChange={() => setTarget("other")} className="size-4 accent-[var(--color-brand-green-text)]" />
            <span>Another staff member</span>
          </label>
        ) : (
          <p className="hint">Loan officers assign work to themselves. A credit manager can assign to others.</p>
        )}
      </fieldset>
      {anyone && target === "other" ? (
        <div className="mt-3">
          <label htmlFor={otherId} className="label">
            Staff member id
          </label>
          <input
            ref={otherRef}
            id={otherId}
            className="input font-mono"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={otherError ? true : undefined}
            aria-describedby={otherError ? `${otherId}-error` : undefined}
          />
          {otherError ? (
            <p id={`${otherId}-error`} className="field-error">
              {otherError}
            </p>
          ) : null}
        </div>
      ) : null}
      {failures.length > 0 ? (
        <div role="alert" className="alert-error mt-4">
          <p className="flex items-center gap-2 font-semibold">
            <Icon name="circle-alert" size={18} className="text-danger" />
            {failures.length === 1 ? "1 application was not assigned" : `${failures.length} applications were not assigned`}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {failures.map((f) => (
              <li key={f.id}>
                <span className="font-mono">{f.id}</span>: {f.error.detail ?? f.error.message}
              </li>
            ))}
          </ul>
          <p className="mt-2">Retrying is safe: an application that was already assigned is not assigned twice.</p>
        </div>
      ) : null}
    </Modal>
  );
}
