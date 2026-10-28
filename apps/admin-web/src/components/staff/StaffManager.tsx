"use client";

import type { StaffMember, StaffRole } from "@lendwise/api-types";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { inviteStaff, listStaff, updateStaff, type ApiFailure } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { ROLE_LABELS } from "@/lib/roles";
import { emailError, fullNameError, normaliseEmail } from "@/lib/validation";

import { MemberStatusChip, RoleTag } from "../Chips";
import { ConfirmDialog } from "../ConfirmDialog";
import { Icon } from "../Icon";
import { Modal } from "../Modal";
import { useMe } from "../shell/MeContext";
import { ListFooter, ListHeader, SearchBox } from "../ListParts";
import { EmptyState, ErrorState, LoadingState } from "../StateViews";
import { RolePicker } from "./RolePicker";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: StaffMember[]; next: string | null };
type Edit = { kind: "roles"; member: StaffMember } | { kind: "active"; member: StaffMember } | null;

/** The backend's self-protection 409 (`cannot_modify_self`), worded for the admin. */
export const SELF_MESSAGE = "You can't remove your own Admin role or deactivate your own account. Ask another admin to make this change.";

function updateProblem(error: ApiFailure): string {
  if (error.status === 409 && error.code === "cannot_modify_self") return SELF_MESSAGE;
  if (error.status === 409) return `This change conflicts with the member's current state.${error.detail ? ` ${error.detail}` : ""}`;
  if (error.status === 403) return "Only admins can change staff accounts.";
  if (error.status === 404) return "This staff member no longer exists. Reload the list.";
  if (isTransient(error.status)) return "The service could not be reached. Trying again is safe.";
  return error.detail ?? error.message;
}

/** Staff management (admins): list, invite, edit roles, deactivate and reactivate. */
export function StaffManager() {
  const me = useMe();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [inviting, setInviting] = useState(false);
  const [edit, setEdit] = useState<Edit>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const rows = useMemo(
    () => (load.kind === "loaded" ? load.items.filter((m) => `${m.full_name} ${m.email}`.toLowerCase().includes(query.toLowerCase())) : []),
    [load, query],
  );

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listStaff();
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, []);
  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listStaff(load.next);
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  function replace(member: StaffMember, text: string) {
    setLoad((l) => (l.kind === "loaded" ? { ...l, items: l.items.some((m) => m.id === member.id) ? l.items.map((m) => (m.id === member.id ? member : m)) : [member, ...l.items] } : l));
    setNotice(text);
  }

  return (
    <>
      <ListHeader title="Staff" lead="Who can use the console and what they can do. Invites email a set-password link valid for 72 hours.">
        <SearchBox label="Find staff by name or email" placeholder="Name or email" onSearch={setQuery} />
        <button type="button" className="btn-primary shrink-0" onClick={() => setInviting(true)}>
          <Icon name="user-plus" size={18} />
          Invite staff
        </button>
      </ListHeader>
      <div role="status" className={notice ? "alert-success mb-4 flex items-center gap-2" : "sr-only"}>
        {notice ? <Icon name="circle-check" size={18} className="shrink-0 text-brand-green-text" /> : null}
        {notice}
      </div>
      {load.kind === "loading" ? <LoadingState label="Loading staff…" /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchFirst()} title="Couldn't load staff" /> : null}
      {load.kind === "loaded" && rows.length === 0 ? (
        <EmptyState icon="users" title={load.items.length ? "No match" : "No staff yet"}>
          {load.items.length ? "No loaded staff member matches that name or email." : "Invite the first colleague."}
        </EmptyState>
      ) : null}
      {load.kind === "loaded" && rows.length > 0 ? (
        <div className="md:overflow-x-auto md:rounded-[6px] md:border md:border-line md:bg-surface">
          <table className="rtable w-full border-collapse text-sm">
            <caption className="sr-only">Staff members</caption>
            <thead>
              <tr>
                <th scope="col" className="th">Name</th>
                <th scope="col" className="th">Roles</th>
                <th scope="col" className="th">Status</th>
                <th scope="col" className="th">Last sign-in</th>
                <th scope="col" className="th">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td className="td" data-label="Name">
                    <span className="text-right md:text-left">
                      <span className="font-semibold">
                        {m.full_name}
                        {m.id === me.id ? <span className="ml-2 rounded-chip bg-surface-raised px-2 py-0.5 text-xs ring-1 ring-line">You</span> : null}
                      </span>
                      <span className="block break-all text-xs text-text-muted">{m.email}</span>
                    </span>
                  </td>
                  <td className="td" data-label="Roles">
                    <span className="flex flex-wrap justify-end gap-1 md:justify-start">
                      {m.roles.map((r) => (
                        <RoleTag key={r} role={r} />
                      ))}
                    </span>
                  </td>
                  <td className="td" data-label="Status">
                    <MemberStatusChip active={m.active} activated={m.activated_at !== null} />
                  </td>
                  <td className="td" data-label="Last sign-in">
                    {m.last_sign_in_at ? formatDateTime(m.last_sign_in_at) : <span className="text-text-muted">Never</span>}
                  </td>
                  <td className="td" data-label="Actions">
                    <span className="flex flex-wrap justify-end gap-2 md:justify-start">
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setEdit({ kind: "roles", member: m })} aria-label={`Edit roles for ${m.full_name}`}>
                        Edit roles
                      </button>
                      <button type="button" className="btn-secondary btn-sm" onClick={() => setEdit({ kind: "active", member: m })} aria-label={`${m.active ? "Deactivate" : "Reactivate"} ${m.full_name}`}>
                        {m.active ? "Deactivate" : "Reactivate"}
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ListFooter shown={rows.length} loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} />
        </div>
      ) : null}

      {inviting ? <InviteDialog onClose={() => setInviting(false)} onInvited={(m) => replace(m, `Invite sent to ${m.email}. The set-password link is valid for 72 hours.`)} /> : null}
      {edit?.kind === "roles" ? <RolesDialog member={edit.member} onClose={() => setEdit(null)} onSaved={(m) => replace(m, `Roles updated for ${m.full_name}.`)} /> : null}
      {edit?.kind === "active" ? (
        <ActiveDialog
          member={edit.member}
          onClose={() => setEdit(null)}
          onSaved={(m) => replace(m, m.active ? `${m.full_name} can sign in again.` : `${m.full_name} is deactivated and signed out everywhere.`)}
        />
      ) : null}
    </>
  );
}

export function InviteDialog({ onClose, onInvited }: { onClose: () => void; onInvited: (m: StaffMember) => void }) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [roles, setRoles] = useState<StaffRole[]>([]);
  const [errors, setErrors] = useState<{ email?: string | null; name?: string | null; roles?: string | null }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<Attempt<{ email: string; full_name: string; roles: StaffRole[] }> | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  async function submit() {
    const found = { email: emailError(email), name: fullNameError(name), roles: roles.length ? null : "Choose at least one role." };
    setErrors(found);
    if (found.email || found.name || found.roles) return;
    const payload = { email: normaliseEmail(email), full_name: name.trim(), roles };
    attempt.current = resolveAttempt(attempt.current, payload, () => newIdempotencyKey("invite"));
    setBusy(true);
    setProblem(null);
    const result = await inviteStaff(payload, attempt.current.idempotencyKey);
    setBusy(false);
    if (result.ok) {
      onInvited(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    if (result.status === 409 && result.code === "email_in_use") {
      setErrors({ email: "An account already uses this email. Edit that member instead." });
      emailRef.current?.focus();
    } else setProblem(isTransient(result.status) ? "The invite may not have been sent because the service could not be reached. Sending again is safe: it won't create a second invite." : (result.detail ?? result.message));
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Invite staff"
      size="lg"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={() => void submit()} disabled={busy}>
            {busy ? "Sending…" : "Send invite"}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor={`${id}-email`} className="label">
            Work email
          </label>
          <input
            ref={emailRef}
            id={`${id}-email`}
            type="email"
            className="input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? `${id}-email-error` : undefined}
          />
          {errors.email ? (
            <p id={`${id}-email-error`} className="field-error">
              {errors.email}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor={`${id}-name`} className="label">
            Full name
          </label>
          <input
            id={`${id}-name`}
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${id}-name-error` : undefined}
          />
          {errors.name ? (
            <p id={`${id}-name-error`} className="field-error">
              {errors.name}
            </p>
          ) : null}
        </div>
        <RolePicker value={roles} onChange={setRoles} error={errors.roles} disabled={busy} />
        {problem ? (
          <p role="alert" className="alert-error">
            {problem}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function RolesDialog({ member, onClose, onSaved }: { member: StaffMember; onClose: () => void; onSaved: (m: StaffMember) => void }) {
  const me = useMe();
  const [roles, setRoles] = useState<StaffRole[]>(member.roles);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<Attempt<{ roles: StaffRole[] }> | null>(null);
  const removingOwnAdmin = member.id === me.id && member.roles.includes("admin") && !roles.includes("admin");

  async function save() {
    attempt.current = resolveAttempt(attempt.current, { roles }, () => newIdempotencyKey("staff"));
    setBusy(true);
    setProblem(null);
    const result = await updateStaff(member.id, { roles }, attempt.current.idempotencyKey);
    setBusy(false);
    setConfirming(false);
    if (result.ok) {
      onSaved(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(updateProblem(result));
  }

  const added = roles.filter((r) => !member.roles.includes(r));
  const removed = member.roles.filter((r) => !roles.includes(r));

  return (
    <>
      <Modal
        open={!confirming}
        onClose={onClose}
        title={`Roles for ${member.full_name}`}
        size="lg"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={busy}
              onClick={() => {
                if (roles.length === 0) return setError("Choose at least one role.");
                if (added.length === 0 && removed.length === 0) return setError("Nothing has changed.");
                setError(null);
                setConfirming(true);
              }}
            >
              Review change…
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {problem ? (
            <p role="alert" className="alert-error flex gap-2">
              <Icon name="circle-alert" size={18} className="mt-0.5 shrink-0 text-danger" />
              {problem}
            </p>
          ) : null}
          <RolePicker value={roles} onChange={setRoles} error={error} disabled={busy} />
          {removingOwnAdmin ? <p className="notice-warning">You are removing your own Admin role. The lending service will refuse this; another admin must do it.</p> : null}
        </div>
      </Modal>
      <ConfirmDialog open={confirming} title="Confirm role change" confirmLabel="Save roles" busy={busy} onConfirm={() => void save()} onCancel={() => setConfirming(false)}>
        <dl className="space-y-2">
          <div>
            <dt className="font-semibold">Member</dt>
            <dd>
              {member.full_name} · {member.email}
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Adds</dt>
            <dd>{added.length ? added.map((r) => ROLE_LABELS[r]).join(", ") : "Nothing"}</dd>
          </div>
          <div>
            <dt className="font-semibold">Removes</dt>
            <dd>{removed.length ? removed.map((r) => ROLE_LABELS[r]).join(", ") : "Nothing"}</dd>
          </div>
        </dl>
      </ConfirmDialog>
    </>
  );
}

function ActiveDialog({ member, onClose, onSaved }: { member: StaffMember; onClose: () => void; onSaved: (m: StaffMember) => void }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const attempt = useRef<Attempt<{ active: boolean }> | null>(null);
  const next = !member.active;

  async function save() {
    attempt.current = resolveAttempt(attempt.current, { active: next }, () => newIdempotencyKey("staff"));
    setBusy(true);
    setProblem(null);
    const result = await updateStaff(member.id, { active: next }, attempt.current.idempotencyKey);
    setBusy(false);
    if (result.ok) {
      onSaved(result.data);
      onClose();
      return;
    }
    if (!isTransient(result.status)) attempt.current = null;
    setProblem(updateProblem(result));
  }

  return (
    <ConfirmDialog
      open
      title={next ? `Reactivate ${member.full_name}?` : `Deactivate ${member.full_name}?`}
      confirmLabel={next ? "Reactivate" : "Deactivate"}
      confirmTone={next ? "primary" : "danger"}
      busy={busy}
      onConfirm={() => void save()}
      onCancel={onClose}
    >
      {next ? (
        <p>{member.email} will be able to sign in again with their existing password and roles.</p>
      ) : (
        <p>
          {member.email} will be signed out everywhere at once and cannot sign in until reactivated. An unused invite link is cancelled. Their past decisions stay in the record.
        </p>
      )}
      {problem ? (
        <p role="alert" className="alert-error mt-3 flex gap-2">
          <Icon name="circle-alert" size={18} className="mt-0.5 shrink-0 text-danger" />
          {problem}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
