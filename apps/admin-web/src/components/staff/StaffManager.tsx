"use client";

import type { StaffMember, StaffRole } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, TriangleAlert, UserCheck, UserMinus, UserPlus, Users } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { DataTable, DateCell, PersonCell } from "@/components/app/DataTable";
import { DetailList } from "@/components/app/DetailLayout";
import { notify } from "@/components/app/notify";
import { StatusBadge } from "@/components/app/StatusBadge";
import { LoadMore } from "@/components/lists/LoadMore";
import { describedBy, Field, FormDialog, Problem } from "@/components/settings/FormDialog";
import { useMe } from "@/components/shell/MeContext";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inviteStaff, listStaff, updateStaff, type ApiFailure } from "@/lib/client-api";
import { formatDateTime } from "@/lib/format";
import { isTransient, newIdempotencyKey, resolveAttempt, type Attempt } from "@/lib/idempotency";
import { ROLE_LABELS } from "@/lib/roles";
import { emailError, fullNameError, normaliseEmail } from "@/lib/validation";

import { RolePicker } from "./RolePicker";
import { celebrate } from "@/components/app/SuccessOverlay";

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

function memberStatus(m: StaffMember) {
  if (!m.active) return <StatusBadge variant="dot" tone="neutral" label="Deactivated" sub="Can't sign in" />;
  if (m.activated_at === null) return <StatusBadge variant="dot" tone="info" label="Invite sent" sub="Password not set yet" />;
  return <StatusBadge variant="dot" tone="success" label="Active" />;
}

function columns(meId: string, edit: (e: Edit) => void): ColumnDef<StaffMember, unknown>[] {
  return [
    {
      id: "name",
      header: "Name",
      accessorFn: (m) => `${m.full_name} ${m.email}`,
      cell: ({ row }) => <PersonCell name={row.original.full_name} detail={row.original.email} badge={row.original.id === meId ? <Badge variant="outline">You</Badge> : null} />,
    },
    {
      id: "roles",
      header: "Roles",
      enableSorting: false,
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => (
        <span className="flex flex-wrap gap-1.5">
          {row.original.roles.map((r) => (
            <span key={r} className="rounded-full border border-primary/25 bg-accent px-2.5 text-[0.7rem] leading-6 font-bold tracking-wide text-accent-foreground uppercase">
              {ROLE_LABELS[r] ?? r}
            </span>
          ))}
        </span>
      ),
    },
    { id: "status", header: "Status", accessorFn: (m) => (!m.active ? "Deactivated" : m.activated_at === null ? "Invite sent" : "Active"), cell: ({ row }) => memberStatus(row.original) },
    {
      id: "signin",
      header: "Last signed in",
      accessorFn: (m) => m.last_sign_in_at ?? "",
      meta: { className: "hidden lg:table-cell" },
      cell: ({ row }) => (row.original.last_sign_in_at ? <DateCell iso={row.original.last_sign_in_at} text={formatDateTime(row.original.last_sign_in_at)} /> : <span className="text-sm text-muted-foreground">Never</span>),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      enableSorting: false,
      meta: { className: "text-right" },
      cell: ({ row }) => {
        const m = row.original;
        return (
          <span className="flex justify-end gap-2">
            <Button variant="outline" size="icon" className="size-9 rounded-lg text-muted-foreground" title="Edit roles" onClick={() => edit({ kind: "roles", member: m })} aria-label={`Edit roles for ${m.full_name}`}>
              <Pencil aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              className={m.active ? "size-9 rounded-lg text-muted-foreground hover:text-destructive" : "size-9 rounded-lg text-muted-foreground"}
              title={m.active ? "Deactivate" : "Reactivate"}
              onClick={() => edit({ kind: "active", member: m })}
              aria-label={`${m.active ? "Deactivate" : "Reactivate"} ${m.full_name}`}
            >
              {m.active ? <UserMinus aria-hidden="true" /> : <UserCheck aria-hidden="true" />}
            </Button>
          </span>
        );
      },
    },
  ];
}

/**
 * Settings › Staff (admins): who can use the console and what they can do. `embedded` drops the
 * card's own title so it can sit inside the Settings "Staff & access" section.
 */
export function StaffManager({ embedded = false }: { embedded?: boolean } = {}) {
  const me = useMe();
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });
  const [inviting, setInviting] = useState(false);
  const [edit, setEdit] = useState<Edit>(null);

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

  function replace(member: StaffMember) {
    setLoad((l) => (l.kind === "loaded" ? { ...l, items: l.items.some((m) => m.id === member.id) ? l.items.map((m) => (m.id === member.id ? member : m)) : [member, ...l.items] } : l));
  }

  const cols = useMemo(() => columns(me.id, setEdit), [me.id]);

  return (
    <>
      <DataTable
        title={embedded ? undefined : "Staff"}
        titleAs="h1"
        count={load.kind === "loaded" ? (load.next ? `${load.items.length}+` : load.items.length) : undefined}
        description={embedded ? undefined : "Who can use the console and what they can do. An invite emails a link to set a password, valid for 72 hours."}
        actions={
          <Button onClick={() => setInviting(true)}>
            <UserPlus aria-hidden="true" />
            Invite staff
          </Button>
        }
        caption="Staff members"
        columns={cols}
        data={load.kind === "loaded" ? load.items : []}
        getRowId={(m) => m.id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchFirst()}
        search={{ placeholder: "Name or email", label: "Find staff by name or email" }}
        paging={{ mode: "client", pageSize: 10 }}
        footer={load.kind === "loaded" && (load.next || more.error) ? <LoadMore noun="staff members" loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} /> : undefined}
        empty={{ icon: Users, title: "No staff yet", description: "Invite the first colleague." }}
      />

      {inviting ? (
        <InviteDialog
          onClose={() => setInviting(false)}
          onInvited={(m) => {
            replace(m);
            celebrate({ title: "Invite sent", description: `${m.email} has a link to set a password. It is valid for 72 hours.` });
          }}
        />
      ) : null}
      {edit?.kind === "roles" ? (
        <RolesDialog
          member={edit.member}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            replace(m);
            notify.success(`Roles updated for ${m.full_name}`);
          }}
        />
      ) : null}
      {edit?.kind === "active" ? (
        <ActiveDialog
          member={edit.member}
          onClose={() => setEdit(null)}
          onSaved={(m) => {
            replace(m);
            notify.success(m.active ? `${m.full_name} can sign in again` : `${m.full_name} is deactivated`, m.active ? undefined : "They are signed out everywhere.");
          }}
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
    <FormDialog wide onClose={onClose} title="Invite staff" description="They get an email with a link to set their password." submitLabel="Send invite" busy={busy} onSubmit={() => void submit()}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${id}-email`} label="Work email" error={errors.email}>
          <Input
            ref={emailRef}
            id={`${id}-email`}
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="off"
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={describedBy(`${id}-email`, false, errors.email)}
          />
        </Field>
        <Field id={`${id}-name`} label="Full name" error={errors.name}>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={describedBy(`${id}-name`, false, errors.name)}
          />
        </Field>
      </div>
      <RolePicker value={roles} onChange={setRoles} error={errors.roles} disabled={busy} />
      {problem ? <Problem>{problem}</Problem> : null}
    </FormDialog>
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
  const added = roles.filter((r) => !member.roles.includes(r));
  const removed = member.roles.filter((r) => !roles.includes(r));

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

  return (
    <>
      <FormDialog
        wide
        open={!confirming}
        onClose={onClose}
        title={`Roles for ${member.full_name}`}
        description={member.email}
        submitLabel="Review change…"
        onSubmit={() => {
          if (roles.length === 0) return setError("Choose at least one role.");
          if (added.length === 0 && removed.length === 0) return setError("Nothing has changed.");
          setError(null);
          setConfirming(true);
        }}
      >
        {problem ? <Problem>{problem}</Problem> : null}
        <RolePicker value={roles} onChange={setRoles} error={error} disabled={busy} />
        {removingOwnAdmin ? (
          <Alert variant="warning" role="note">
            <TriangleAlert aria-hidden="true" />
            <AlertDescription>You are removing your own Admin role. The lending service will refuse this; another admin must do it.</AlertDescription>
          </Alert>
        ) : null}
      </FormDialog>
      <ConfirmDialog
        open={confirming}
        onOpenChange={(open) => (open ? undefined : setConfirming(false))}
        title="Save the role change?"
        description={`${member.full_name}, ${member.email}`}
        confirmLabel="Save roles"
        busy={busy}
        onConfirm={save}
      >
        <DetailList
          className="sm:grid-cols-1"
          items={[
            { label: "Adds", value: added.length ? added.map((r) => ROLE_LABELS[r]).join(", ") : "Nothing" },
            { label: "Removes", value: removed.length ? removed.map((r) => ROLE_LABELS[r]).join(", ") : "Nothing" },
          ]}
        />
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
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={next ? `Reactivate ${member.full_name}?` : `Deactivate ${member.full_name}?`}
      description={
        next
          ? `${member.email} will be able to sign in again with their existing password and roles.`
          : `${member.email} will be signed out everywhere at once and cannot sign in until reactivated. An unused invite link is cancelled. Their past decisions stay in the record.`
      }
      confirmLabel={next ? "Reactivate" : "Deactivate"}
      destructive={!next}
      busy={busy}
      onConfirm={save}
    >
      {problem ? <Problem>{problem}</Problem> : null}
    </ConfirmDialog>
  );
}
