"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { displayName, roleLabel, useMe } from "@/components/shell/MeContext";
import { MyPhoto } from "@/components/shell/MyPhoto";
import { Button } from "@/components/ui/kit";
import { signOut } from "@/components/shell/signOut";
import { Field } from "@/components/ui/Field";
import { Icon, type IconName } from "@/components/ui/Icon";
import { alertDone, confirmAction, toast, working } from "@/lib/alerts";
import { request } from "@/lib/client-api";
import { ALERT_LABELS, readPrefs, writePrefs, type AlertKind } from "@/lib/notification-prefs";
import { cn } from "@/lib/utils";

import { SettingsCard, SettingsPage } from "./SettingsShell";

/** Figma "LendWise / Settings / My profile". Staff change their own name; email is the sign-in. */
export function Profile() {
  const me = useMe();
  const router = useRouter();
  const current = displayName(me);
  const [name, setName] = useState(current);
  const [error, setError] = useState<string | null>(null);
  const changed = name.trim() !== current && name.trim().length > 0;

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return void alertDone("Photo too large", "Choose a photo under 5 MB.", "error");
    const form = new FormData();
    form.append("file", file);
    const r = await working("Uploading your photo…", () => request<unknown>("/api/me/avatar", { method: "PUT", body: form }));
    if (!r.ok) return void alertDone("Could not upload", r.detail ?? r.message, "error");
    void alertDone("Photo updated", "Your new photo shows across the console.");
    router.refresh();
  }

  async function removePhoto() {
    if (!(await confirmAction("Remove your photo?", "Your initials will show instead.", "Remove"))) return;
    const r = await working("Removing your photo…", () => request<unknown>("/api/me/avatar", { method: "DELETE" }));
    if (!r.ok) return void alertDone("Could not remove", r.detail ?? r.message, "error");
    void toast("Photo removed");
    router.refresh();
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!changed) return;
    setError(null);
    const r = await working("Saving your profile…", () =>
      request<unknown>("/api/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ full_name: name.trim() }),
      }),
    );
    if (!r.ok) return setError(r.detail ?? r.message);
    void alertDone("Profile updated", "Your new name shows across the console.");
    router.refresh();
  }

  return (
    <SettingsPage title="My profile" description="Manage your personal account information.">
      <SettingsCard>
        <div className="flex flex-col items-start gap-4 border-b border-line pb-6 sm:flex-row sm:items-center">
          <MyPhoto size={88} className="text-2xl" />
          <div className="min-w-0 flex-1">
            <p className="text-2xl font-semibold text-ink">{current}</p>
            <p className="mt-1 text-sm text-ink-2">{roleLabel(me)}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl bg-lavender-100 px-4 text-sm font-medium text-brand hover:bg-lavender-200">
                <Icon name="edit-2" className="size-4" />
                {me.avatar_version ? "Change photo" : "Upload photo"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => void upload(e)} />
              </label>
              {me.avatar_version ? (
                <button type="button" onClick={() => void removePhoto()} className="h-10 rounded-xl px-3 text-sm text-ink-2 hover:bg-canvas hover:text-red">
                  Remove
                </button>
              ) : null}
              <span className="text-xs text-ink-2">JPEG, PNG or WebP, up to 5 MB.</span>
            </div>
          </div>
        </div>
        <form onSubmit={(e) => void save(e)}>
          <h2 className="mt-8 text-base font-medium text-ink">Personal details</h2>
          <div className="mt-4 grid gap-6 md:grid-cols-2">
            <Field id="me-name" label="Full name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
            <Field id="me-email" label="Email address" value={me.email ?? ""} readOnly disabled />
          </div>
          <p className="mt-3 text-xs text-ink-2">Your email is how you sign in. Ask an admin if it needs to change.</p>
          {error ? <p className="mt-4 rounded-xl bg-red-bg px-4 py-3 text-sm text-red">{error}</p> : null}
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" disabled={!changed} onClick={() => setName(current)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!changed} className="disabled:bg-lavender-300 disabled:opacity-100">
              Save changes
            </Button>
          </div>
        </form>
      </SettingsCard>
    </SettingsPage>
  );
}

function Row({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: React.ReactNode }) {
  return (
    <li className="flex flex-col items-start gap-4 py-6 sm:flex-row sm:items-center">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-lavender-100">
        <Icon name={icon} className="text-brand" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-medium text-ink">{title}</p>
        <p className="mt-1 text-sm text-ink-2">{text}</p>
      </div>
      {action}
    </li>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  show,
  autoComplete,
  hint,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  autoComplete: string;
  hint?: string;
}) {
  return (
    <label htmlFor={id} className="grid gap-2">
      <span className="text-sm font-medium text-ink">{label}</span>
      <input
        id={id}
        type={show ? "text" : "password"}
        value={value}
        autoComplete={autoComplete}
        maxLength={128}
        onChange={(e) => onChange(e.target.value)}
        className="h-12 w-full rounded-xl border border-line bg-surface px-4 text-sm text-ink outline-none focus:border-brand"
      />
      {hint ? <span className="text-xs text-ink-2">{hint}</span> : null}
    </label>
  );
}

/** Figma "LendWise / Settings / Security": change the password and end this session. */
export function Security() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strong = next.length >= 10;
  const ready = current.length > 0 && strong && next === again;

  async function change(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return setError(!strong ? "Use at least 10 characters." : next !== again ? "The two new passwords don't match." : "Enter your current password.");
    setError(null);
    const r = await working("Changing your password…", () =>
      request<unknown>("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: current, new_password: next }),
      }),
    );
    if (!r.ok) return setError(r.code === "wrong_current_password" ? "Your current password is not right." : (r.detail ?? r.message));
    setCurrent("");
    setNext("");
    setAgain("");
    void alertDone("Password changed", "Use it next time you sign in. Any other device signed in to your account was signed out.");
  }

  return (
    <SettingsPage title="Security" description="Your password and this session.">
      <div className="grid gap-6">
        <SettingsCard>
          <form onSubmit={(e) => void change(e)}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-base font-medium text-ink">Change password</h2>
              <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs text-ink-2">
                <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="size-4 accent-brand" />
                Show passwords
              </label>
            </div>
            <div className="mt-4 grid gap-5 md:max-w-[480px]">
              <PasswordField id="pw-current" label="Current password" value={current} onChange={setCurrent} show={show} autoComplete="current-password" />
              <PasswordField
                id="pw-new"
                label="New password"
                value={next}
                onChange={setNext}
                show={show}
                autoComplete="new-password"
                hint="At least 10 characters. A short sentence is easy to remember."
              />
              <PasswordField id="pw-again" label="Confirm new password" value={again} onChange={setAgain} show={show} autoComplete="new-password" />
              <div className="flex gap-2" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className={cn(
                      "h-1.5 flex-1 rounded-full transition-colors",
                      next.length >= [1, 10, 16][i] ? ["bg-red", "bg-amber", "bg-green"][Math.min(2, next.length >= 16 ? 2 : next.length >= 10 ? 1 : 0)] : "bg-canvas",
                    )}
                  />
                ))}
              </div>
            </div>
            {error ? <p className="mt-4 rounded-xl bg-red-bg px-4 py-3 text-sm text-red md:max-w-[480px]">{error}</p> : null}
            <div className="mt-6 flex md:max-w-[480px] md:justify-end">
              <Button type="submit" disabled={!current || !next || !again} className="disabled:bg-lavender-300 disabled:opacity-100">
                Update password
              </Button>
            </div>
          </form>
        </SettingsCard>
        <SettingsCard>
          <h2 className="text-base font-medium text-ink">Sessions</h2>
          <ul className="divide-y divide-line">
            <Row
              icon="clock"
              title="This device"
              text="Signing out ends your session here. Changing your password signs out every other device."
              action={
                <button type="button" onClick={() => void signOut()} className="h-11 w-full shrink-0 rounded-xl border border-line text-sm text-ink hover:bg-canvas sm:w-[132px]">
                  Log out
                </button>
              }
            />
          </ul>
        </SettingsCard>
      </div>
    </SettingsPage>
  );
}

/** Figma "LendWise / Settings / Notifications": what the bell in the top bar shows. */
export function NotificationSettings() {
  const [prefs, setPrefs] = useState<Record<AlertKind, boolean> | null>(null);
  useEffect(() => {
    setPrefs(readPrefs());
  }, []);
  const toggle = (k: AlertKind) => {
    if (!prefs) return;
    const next = { ...prefs, [k]: !prefs[k] };
    setPrefs(next);
    writePrefs(next);
    void toast("Preferences saved");
  };
  return (
    <SettingsPage title="Notifications" description="Manage how you receive alerts.">
      <SettingsCard>
        <h2 className="text-base font-medium text-ink">Notification preferences</h2>
        <p className="mt-3 text-xs text-ink-2">Choose what the bell in the top bar shows. Saved on this device.</p>
        <ul className="mt-2 divide-y divide-line">
          {(Object.keys(ALERT_LABELS) as AlertKind[]).map((k) => (
            <li key={k} className="flex items-center justify-between gap-4 py-6">
              <span id={`pref-${k}`} className="text-sm text-ink">
                {ALERT_LABELS[k]}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={prefs?.[k] ?? false}
                aria-labelledby={`pref-${k}`}
                disabled={!prefs}
                onClick={() => toggle(k)}
                className={cn("relative h-6 w-10 shrink-0 rounded-full transition-colors", prefs?.[k] ? "bg-brand" : "bg-[#e3e2ea]")}
              >
                <span className={cn("absolute top-1 size-4 rounded-full bg-white transition-[left]", prefs?.[k] ? "left-5" : "left-1")} />
              </button>
            </li>
          ))}
        </ul>
      </SettingsCard>
    </SettingsPage>
  );
}

/** Figma "LendWise / Settings / General". These are fixed for this deployment. */
export function General() {
  return (
    <SettingsPage title="General" description="Company information and branding.">
      <SettingsCard>
        <div className="flex flex-col items-start gap-4 border-b border-line pb-6 sm:flex-row sm:items-center">
          <span className="flex size-[72px] shrink-0 items-center justify-center rounded-2xl bg-brand">
            {/* eslint-disable-next-line @next/next/no-img-element -- static brand mark */}
            <img src="/logo-mark.svg" alt="" className="h-9 w-auto brightness-0 invert" />
          </span>
          <div>
            <p className="text-2xl font-semibold text-ink">LendWise</p>
            <p className="mt-1 text-xs text-ink-2">Company logo</p>
          </div>
        </div>
        <h2 className="mt-8 text-base font-medium text-ink">Workspace details</h2>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <Field id="ws-name" label="Company name" value="LendWise" readOnly disabled />
          <Field id="ws-currency" label="Currency" value="UGX — Uganda Shilling" readOnly disabled />
          <Field id="ws-tz" label="Time zone" value="Africa/Kampala" readOnly disabled />
        </div>
        <p className="mt-6 text-xs text-ink-2">These are fixed for this workspace.</p>
      </SettingsCard>
    </SettingsPage>
  );
}

const SERVICES: { name: string; use: string }[] = [
  { name: "Flutterwave", use: "Loan payouts and repayments by mobile money." },
  { name: "Firebase", use: "Customer sign-in and push notifications." },
  { name: "Africa's Talking", use: "SMS messages to customers." },
  { name: "Email service", use: "Staff invites and customer emails." },
];

/** Figma "LendWise / Settings / Integrations". No keys or secrets are shown here. */
export function Integrations() {
  return (
    <SettingsPage title="Integrations" description="Services the platform uses.">
      <SettingsCard>
        <p className="rounded-xl bg-canvas px-4 py-4 text-sm text-ink-2">No credentials or secret API keys are displayed. Keys are managed on the server.</p>
        <ul className="divide-y divide-line">
          {SERVICES.map((s) => (
            <li key={s.name} className="py-6">
              <p className="text-base font-medium text-ink">{s.name}</p>
              <p className="mt-1 text-xs text-ink-2">{s.use}</p>
            </li>
          ))}
        </ul>
      </SettingsCard>
    </SettingsPage>
  );
}
