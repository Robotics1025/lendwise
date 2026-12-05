"use client";

import { useEffect, useState } from "react";

import { displayName, initials, roleLabel, useMe } from "@/components/shell/MeContext";
import { signOut } from "@/components/shell/signOut";
import { Field } from "@/components/ui/Field";
import { Icon, type IconName } from "@/components/ui/Icon";
import { toast } from "@/lib/alerts";
import { ALERT_LABELS, readPrefs, writePrefs, type AlertKind } from "@/lib/notification-prefs";
import { cn } from "@/lib/utils";

import { SettingsCard, SettingsPage } from "./SettingsShell";

/** Figma "LendWise / Settings / My profile". Names and emails are set when staff are invited. */
export function Profile() {
  const me = useMe();
  const name = displayName(me);
  return (
    <SettingsPage title="My profile" description="Manage your personal account information.">
      <SettingsCard>
        <div className="flex items-center gap-4 border-b border-line pb-6">
          <span className="flex size-[72px] items-center justify-center rounded-full bg-canvas text-xl font-semibold text-ink">{initials(name)}</span>
          <div>
            <p className="text-2xl font-semibold text-ink">{name}</p>
            <p className="mt-1 text-sm text-ink-2">{roleLabel(me)}</p>
          </div>
        </div>
        <h2 className="mt-8 text-base font-medium text-ink">Personal details</h2>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <Field id="me-name" label="Full name" value={name} readOnly disabled />
          <Field id="me-email" label="Email address" value={me.email ?? ""} readOnly disabled />
        </div>
        <p className="mt-6 text-xs text-ink-2">Your name and email are set when an admin invites you. Ask an admin if they need to change.</p>
      </SettingsCard>
    </SettingsPage>
  );
}

function Row({ icon, title, text, action }: { icon: IconName; title: string; text: string; action?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-4 py-6">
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

/** Figma "LendWise / Settings / Security": only what the sign-in system supports. */
export function Security() {
  return (
    <SettingsPage title="Security" description="How you sign in to the console.">
      <SettingsCard>
        <h2 className="text-base font-medium text-ink">Sign-in & access</h2>
        <ul className="divide-y divide-line">
          <Row icon="security-user" title="Password" text="To change your password, ask an admin to send you a new set-password link." />
          <Row
            icon="clock"
            title="This session"
            text="Signing out ends this session on this device."
            action={
              <button type="button" onClick={() => void signOut()} className="h-11 w-[132px] shrink-0 rounded-xl border border-line text-sm text-ink hover:bg-canvas">
                Log out
              </button>
            }
          />
        </ul>
      </SettingsCard>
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
            <li key={k} className="flex items-center justify-between py-6">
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
                className={cn("relative h-6 w-10 rounded-full transition-colors", prefs?.[k] ? "bg-brand" : "bg-[#e3e2ea]")}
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
        <div className="flex items-center gap-4 border-b border-line pb-6">
          <span className="flex size-[72px] items-center justify-center rounded-2xl bg-brand">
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
