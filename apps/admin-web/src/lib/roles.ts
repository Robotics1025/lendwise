import type { Role, StaffRole } from "@lendwise/api-types";

/** Staff roles in display order (ADR 0035: one role that acts, one that only looks). */
export const STAFF_ROLES: readonly StaffRole[] = ["admin", "auditor"];

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: "Admin",
  auditor: "Auditor",
};

export const ROLE_HINTS: Record<StaffRole, string> = {
  admin: "Does everything: decides loans and ID checks, pays out, sets levels, answers chats, manages staff.",
  auditor: "Looks only: sees everything an admin sees and changes nothing.",
};

export function isStaffRole(role: string): role is StaffRole {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

export function staffRolesOf(roles: readonly Role[]): StaffRole[] {
  return roles.filter(isStaffRole);
}

export function hasAny(roles: readonly Role[], wanted: readonly Role[]): boolean {
  return roles.some((role) => wanted.includes(role));
}

/** What each console area needs. Mirrors the contract's "Who" column; the backend still enforces it. */
export const ACCESS = {
  applications: ["admin", "auditor"],
  decideApplications: ["admin"],
  identityReviews: ["admin", "auditor"],
  identityDocuments: ["admin"],
  decideIdentity: ["admin"],
  staff: ["admin"],
  // Levels: limits and prices (ADR 0007, ADR 0032). Publishing still needs a second admin.
  limitPolicies: ["admin", "auditor"],
  draftLimitPolicies: ["admin"],
  approveLimitPolicies: ["admin"],
  borrowerLimits: ["admin", "auditor"],
  adjustLimits: ["admin"],
  followUps: ["admin"],
  sendMessages: ["admin"],
  metrics: STAFF_ROLES,
} as const satisfies Record<string, readonly StaffRole[]>;

export type Area = keyof typeof ACCESS;

export function can(roles: readonly Role[], area: Area): boolean {
  return hasAny(roles, ACCESS[area]);
}
