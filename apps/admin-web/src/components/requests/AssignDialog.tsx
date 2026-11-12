"use client";

import type { ApplicationView } from "@lendwise/api-types";
import { CircleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { notify } from "@/components/app/notify";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { assignApplication, type ApiFailure } from "@/lib/client-api";
import { isTransient, newIdempotencyKey } from "@/lib/idempotency";
import { can } from "@/lib/roles";

import { useMe } from "../shell/MeContext";

const STAFF_ID = /^[A-Za-z0-9_.:@-]{1,128}$/;

/**
 * Assign one or more applications. Loan officers take work themselves; credit managers can also
 * give it to another staff member by id. One POST per application, each with its own
 * Idempotency-Key; retrying a failed one reuses that application's key.
 */
export function AssignDialog({
  open,
  applicationIds,
  onClose,
  onAssigned,
}: {
  open: boolean;
  applicationIds: string[];
  onClose: () => void;
  /** Called with every application the backend returned, after all calls finish. */
  onAssigned: (updated: ApplicationView[]) => void;
}) {
  const me = useMe();
  const anyone = can(me.roles, "assignAnyone");
  const id = useId();
  const [target, setTarget] = useState<"me" | "other">("me");
  const [other, setOther] = useState("");
  const [otherError, setOtherError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failures, setFailures] = useState<{ id: string; error: ApiFailure }[]>([]);
  const keys = useRef(new Map<string, string>());
  const otherRef = useRef<HTMLInputElement>(null);

  const pending = failures.length > 0 ? failures.map((f) => f.id) : applicationIds;

  function reset() {
    setFailures([]);
    setTarget("me");
    setOther("");
    setOtherError(null);
  }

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
    for (const appId of pending) {
      const slot = `${appId}:${assignee}`;
      const key = keys.current.get(slot) ?? newIdempotencyKey("assign");
      keys.current.set(slot, key);
      const result = await assignApplication(appId, assignee, key);
      if (result.ok) {
        updated.push(result.data);
        keys.current.delete(slot);
      } else {
        failed.push({ id: appId, error: result });
        if (!isTransient(result.status)) keys.current.delete(slot);
      }
    }
    setBusy(false);
    setFailures(failed);
    if (updated.length > 0) {
      onAssigned(updated);
      notify.success(updated.length === 1 ? `Assigned ${updated[0]!.id}` : `Assigned ${updated.length} applications`);
    }
    if (failed.length === 0) {
      reset();
      onClose();
    }
  }

  const count = pending.length;
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset();
          onClose();
        }
      }}
      title={count === 1 ? "Assign application" : `Assign ${count} applications`}
      description="The person you choose sees it under My queue."
      confirmLabel={failures.length > 0 ? "Retry failed" : "Assign"}
      busy={busy}
      onConfirm={run}
    >
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Assign to</legend>
        <RadioGroup value={target} onValueChange={(v) => setTarget(v as "me" | "other")} disabled={busy}>
          <Label htmlFor={`${id}-me`} className="min-h-11 cursor-pointer rounded-lg border border-border px-3 font-normal has-data-checked:border-primary">
            <RadioGroupItem id={`${id}-me`} value="me" />
            Me ({me.display_name ?? me.email ?? me.id})
          </Label>
          {anyone ? (
            <Label htmlFor={`${id}-other`} className="min-h-11 cursor-pointer rounded-lg border border-border px-3 font-normal has-data-checked:border-primary">
              <RadioGroupItem id={`${id}-other`} value="other" />
              Another staff member
            </Label>
          ) : null}
        </RadioGroup>
        {anyone ? null : <p className="text-sm text-muted-foreground">Loan officers take work themselves. A credit manager can give it to others.</p>}
      </fieldset>
      {anyone && target === "other" ? (
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-staff`}>Staff member id</Label>
          <Input
            ref={otherRef}
            id={`${id}-staff`}
            className="font-mono"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            aria-invalid={otherError ? true : undefined}
            aria-describedby={otherError ? `${id}-staff-error` : undefined}
          />
          {otherError ? (
            <p id={`${id}-staff-error`} className="text-sm text-destructive">
              {otherError}
            </p>
          ) : null}
        </div>
      ) : null}
      {failures.length > 0 ? (
        <Alert variant="destructive" role="alert">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>{failures.length === 1 ? "1 application was not assigned" : `${failures.length} applications were not assigned`}</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {failures.map((f) => (
                <li key={f.id}>
                  <span className="font-mono">{f.id}</span>: {f.error.detail ?? f.error.message}
                </li>
              ))}
            </ul>
            <p>Retrying is safe: an application that was already assigned is not assigned twice.</p>
          </AlertDescription>
        </Alert>
      ) : null}
    </ConfirmDialog>
  );
}
