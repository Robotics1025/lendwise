"use client";

import type { StaffMember, StaffRole } from "@lendwise/api-types";
import { useCallback, useEffect, useState } from "react";

import { initials, useMe } from "@/components/shell/MeContext";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Button, Skeleton } from "@/components/ui/kit";
import { Modal } from "@/components/ui/Modal";
import { RowMenu } from "@/components/ui/RowMenu";
import { alertDone, toast, working } from "@/lib/alerts";
import { inviteStaff, listStaff, updateStaff } from "@/lib/client-api";
import { newIdempotencyKey } from "@/lib/idempotency";
import { ROLE_HINTS, ROLE_LABELS, STAFF_ROLES, can } from "@/lib/roles";
import { cn } from "@/lib/utils";

import { SettingsCard, SettingsPage } from "./SettingsShell";

const roleOf = (m: StaffMember): StaffRole => (m.roles.includes("admin") ? "admin" : "auditor");

function RolePicker({ value, onChange }: { value: StaffRole; onChange: (r: StaffRole) => void }) {
  return (
    <fieldset className="grid gap-3">
      <legend className="mb-2 text-sm font-medium text-ink">Role</legend>
      {STAFF_ROLES.map((r) => (
        <label key={r} className="flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 has-[:checked]:border-brand has-[:checked]:bg-lavender-100">
          <input type="radio" name="role" checked={value === r} onChange={() => onChange(r)} className="mt-1 size-[18px] accent-brand" />
          <span>
            <span className="block text-sm font-medium text-ink">{ROLE_LABELS[r]}</span>
            <span className="block text-xs text-ink-2">{ROLE_HINTS[r]}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function AddStaff({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("auditor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey("invite"));
  async function save() {
    if (!name.trim() || !/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter a name and a valid email address.");
    setBusy(true);
    setError(null);
    const r = await working("Sending the invite…", () => inviteStaff({ full_name: name.trim(), email: email.trim(), roles: [role] }, key), "send");
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onDone();
    void alertDone("Invite sent", `${email.trim()} will get a link to set their password.`);
  }
  return (
    <Modal title="Add staff" description="They get an email with a link to set their password." onClose={onClose} width={500}>
      <div className="grid gap-4">
        <Field id="staff-name" label="Full name" placeholder="Enter full name" value={name} onChange={(e) => setName(e.target.value)} />
        <Field id="staff-email" label="Email address" type="email" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} />
        <RolePicker value={role} onChange={setRole} />
        {error ? (
          <p role="alert" className="text-xs text-red">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="soft" className="w-full sm:w-[140px]" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button className="w-full sm:w-[184px]" onClick={() => void save()} disabled={busy}>
            {busy ? "Sending…" : "Send invite"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ChangeRole({ m, onClose, onDone }: { m: StaffMember; onClose: () => void; onDone: () => void }) {
  const [role, setRole] = useState<StaffRole>(roleOf(m));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey("role"));
  async function save() {
    setBusy(true);
    setError(null);
    const r = await updateStaff(m.id, { roles: [role] }, key);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onDone();
    void toast("Role changed");
  }
  return (
    <Modal title="Change role" description={m.full_name} onClose={onClose} width={500}>
      <RolePicker value={role} onChange={setRole} />
      {error ? (
        <p role="alert" className="mt-3 text-xs text-red">
          {error}
        </p>
      ) : null}
      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="soft" className="w-full sm:w-[140px]" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button className="w-full sm:w-[184px]" onClick={() => void save()} disabled={busy || role === roleOf(m)}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </Modal>
  );
}

function ConfirmActive({ m, onClose, onDone }: { m: StaffMember; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey("active"));
  const off = m.active;
  async function save() {
    setBusy(true);
    setError(null);
    const r = await updateStaff(m.id, { active: !off }, key);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onDone();
    void toast(off ? "Account deactivated" : "Account reactivated");
  }
  return (
    <Modal title={off ? "Deactivate account" : "Reactivate account"} description={m.full_name} onClose={onClose} width={484}>
      <p className="text-sm text-ink">{off ? "They are signed out everywhere at once and can't sign in until reactivated." : "They can sign in again with their password."}</p>
      {error ? (
        <p role="alert" className="mt-3 text-xs text-red">
          {error}
        </p>
      ) : null}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
        <Button variant="outline" onClick={onClose} disabled={busy}>
          Back
        </Button>
        <Button variant={off ? "danger" : "primary"} onClick={() => void save()} disabled={busy}>
          {busy ? "Saving…" : off ? "Deactivate" : "Reactivate"}
        </Button>
      </div>
    </Modal>
  );
}

/** Figma "LendWise / Settings / Team management". */
export function Team() {
  const me = useMe();
  const admin = can(me.roles, "staff");
  const [staff, setStaff] = useState<StaffMember[] | null | "error">(null);
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<{ kind: "add" } | { kind: "role" | "active"; m: StaffMember } | null>(null);
  const fetchAll = useCallback(async () => {
    const items: StaffMember[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 10; i++) {
      const r = await listStaff(cursor);
      if (!r.ok) return setStaff("error");
      items.push(...r.data.items);
      cursor = r.data.next_cursor;
      if (!cursor) break;
    }
    setStaff(items);
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);
  const done = () => {
    setDialog(null);
    void fetchAll();
  };
  const list = Array.isArray(staff) ? staff : [];
  const q = query.trim().toLowerCase();
  const shown = list.filter((m) => !q || `${m.full_name} ${m.email}`.toLowerCase().includes(q));

  if (!admin) {
    return (
      <SettingsPage title="Team management" description="Manage staff accounts and access.">
        <SettingsCard>
          <p className="text-sm text-ink-2">Only admins can see and manage staff accounts.</p>
        </SettingsCard>
      </SettingsPage>
    );
  }
  return (
    <SettingsPage title="Team management" description="Manage staff accounts and access.">
      <SettingsCard>
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-4">
          <div>
            <p className="text-base font-medium text-ink">
              <span className="mr-3">{staff === null ? "…" : list.length}</span>staff accounts
            </p>
            <p className="mt-2 text-xs text-ink-2">Manage access for your team.</p>
          </div>
          <Button className="h-11 w-[140px] shrink-0" onClick={() => setDialog({ kind: "add" })}>
            Add staff
            <Icon name="user-add" className="size-5" />
          </Button>
        </div>
        <label className="mt-4 flex h-12 w-full max-w-[320px] items-center gap-2.5 rounded-xl border border-line px-4 focus-within:border-brand">
          <Icon name="search-normal" className="size-5 text-ink" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search staff by name or email"
            aria-label="Search staff"
            className="min-w-0 flex-1 bg-transparent text-sm text-ink placeholder:text-ink-2 outline-none focus:outline-none focus-visible:outline-none"
          />
        </label>
        {staff === null ? <Skeleton className="mt-6 h-40 w-full" /> : null}
        {staff === "error" ? <p className="mt-6 text-sm text-ink-2">Couldn&apos;t load staff accounts. Refresh to try again.</p> : null}
        {Array.isArray(staff) ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-[11px] text-ink-2">
                  <th className="whitespace-nowrap py-2 pr-4 font-normal">TEAM MEMBER</th>
                  <th className="whitespace-nowrap py-2 pr-4 font-normal">ROLE</th>
                  <th className="whitespace-nowrap py-2 pr-4 font-normal">STATUS</th>
                  <th className="sr-only">Actions</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.id} className="border-b border-line last:border-b-0">
                    <td className="py-7 pr-4">
                      <span className="flex items-center gap-3">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-canvas text-sm font-medium text-ink">{initials(m.full_name)}</span>
                        <span className="grid">
                          <span className="text-ink">{m.full_name}</span>
                          <span className="text-xs text-ink-2">{m.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className="whitespace-nowrap pr-4 text-ink">{ROLE_LABELS[roleOf(m)]}</td>
                    <td className="whitespace-nowrap pr-4">
                      <span className={cn("whitespace-nowrap rounded-full px-2 py-2 text-xs", m.active ? (m.activated_at ? "bg-canvas text-ink-2" : "bg-[#fff4dc] text-[#8a5a00]") : "bg-canvas text-ink-2")}>
                        {!m.active ? "Inactive" : m.activated_at ? "Active" : "Invited"}
                      </span>
                    </td>
                    <td className="w-10 text-right">
                      {m.id === me.id ? null : (
                        <RowMenu
                          label={m.full_name}
                          items={[
                            { label: "Change role", icon: "security-user", onSelect: () => setDialog({ kind: "role", m }) },
                            { label: m.active ? "Deactivate" : "Reactivate", icon: m.active ? "close-circle" : "tick-circle", onSelect: () => setDialog({ kind: "active", m }) },
                          ]}
                        />
                      )}
                    </td>
                  </tr>
                ))}
                {shown.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-10 text-center text-sm text-ink-2">
                      No staff match your search.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        ) : null}
      </SettingsCard>
      {dialog?.kind === "add" ? <AddStaff onClose={() => setDialog(null)} onDone={done} /> : null}
      {dialog?.kind === "role" ? <ChangeRole m={dialog.m} onClose={() => setDialog(null)} onDone={done} /> : null}
      {dialog?.kind === "active" ? <ConfirmActive m={dialog.m} onClose={() => setDialog(null)} onDone={done} /> : null}
    </SettingsPage>
  );
}
