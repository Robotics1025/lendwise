import type { ApplicationStatus, IdentityStatus, StaffRole } from "@lendwise/api-types";
import { StatusChip, type StatusTone } from "@lendwise/ui";

import { IDENTITY_STATUS_LABELS } from "@/lib/identity";
import type { VersionStatus } from "@/lib/products";
import { ROLE_LABELS } from "@/lib/roles";
import type { SlaState } from "@/lib/sla";

import { Icon, type IconName } from "./Icon";

/** Every status chip pairs an icon with text; colour is never the only signal. */
function Chip({ tone, label, icon }: { tone: StatusTone; label: string; icon: IconName }) {
  return <StatusChip tone={tone} label={label} icon={<Icon name={icon} size={16} />} className="whitespace-nowrap" />;
}

const APPLICATION: Record<ApplicationStatus, { tone: StatusTone; label: string; icon: IconName }> = {
  submitted: { tone: "info", label: "Submitted", icon: "inbox" },
  in_review: { tone: "warning", label: "In review", icon: "hourglass" },
  approved: { tone: "success", label: "Approved", icon: "circle-check" },
  offer_accepted: { tone: "success", label: "Offer accepted", icon: "check" },
  rejected: { tone: "danger", label: "Rejected", icon: "circle-x" },
  offer_expired: { tone: "neutral", label: "Offer expired", icon: "clock" },
};

export function ApplicationStatusChip({ status }: { status: ApplicationStatus }) {
  return <Chip {...(APPLICATION[status] ?? { tone: "neutral", label: status, icon: "circle" })} />;
}

const IDENTITY: Record<IdentityStatus, { tone: StatusTone; icon: IconName }> = {
  not_started: { tone: "neutral", icon: "circle" },
  in_progress: { tone: "neutral", icon: "pencil" },
  pending: { tone: "warning", icon: "hourglass" },
  verified: { tone: "success", icon: "shield-check" },
  rejected: { tone: "danger", icon: "circle-x" },
};

export function IdentityStatusChip({ status }: { status: IdentityStatus }) {
  const s = IDENTITY[status] ?? IDENTITY.not_started;
  return <Chip tone={s.tone} icon={s.icon} label={IDENTITY_STATUS_LABELS[status] ?? status} />;
}

const VERSION: Record<VersionStatus, { tone: StatusTone; label: string; icon: IconName }> = {
  draft: { tone: "info", label: "Draft", icon: "file-pen" },
  published: { tone: "success", label: "Published", icon: "circle-check" },
  retired: { tone: "neutral", label: "Retired", icon: "archive" },
};

export function VersionStatusChip({ status }: { status: VersionStatus }) {
  return <Chip {...(VERSION[status] ?? { tone: "neutral", label: status, icon: "circle" })} />;
}

export function SlaChip({ state }: { state: SlaState }) {
  return <Chip tone={state.tone} label={state.label} icon={state.tone === "danger" ? "triangle-alert" : "clock"} />;
}

export function MemberStatusChip({ active, activated }: { active: boolean; activated: boolean }) {
  if (!active) return <Chip tone="neutral" label="Deactivated" icon="user-x" />;
  if (!activated) return <Chip tone="info" label="Invite sent" icon="mail" />;
  return <Chip tone="success" label="Active" icon="user-check" />;
}

export function RoleTag({ role }: { role: StaffRole }) {
  return (
    <span className="inline-flex items-center rounded-chip bg-surface-raised px-2.5 py-0.5 text-xs font-medium text-text ring-1 ring-line">
      {ROLE_LABELS[role] ?? role}
    </span>
  );
}
