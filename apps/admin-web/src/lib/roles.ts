import type { Role, StaffRole } from "@lendwise/api-types";

/** Staff roles in display order (docs/api/mvp-contract.md, "Staff accounts and admin sign-in"). */
export const STAFF_ROLES: readonly StaffRole[] = ["loan_officer", "credit_manager", "product_manager", "product_approver", "operations", "auditor", "admin"];

export const ROLE_LABELS: Record<StaffRole, string> = {
  loan_officer: "Loan officer",
  credit_manager: "Credit manager",
  product_manager: "Levels manager",
  product_approver: "Levels approver",
  operations: "Operations",
  auditor: "Auditor",
  admin: "Admin",
};

export const ROLE_HINTS: Record<StaffRole, string> = {
  loan_officer: "Reviews applications and ID checks; assigns work to themselves.",
  credit_manager: "Decides applications and assigns work to officers.",
  product_manager: "Drafts the levels: each level's limit, interest and fee.",
  product_approver: "Publishes levels drafted by someone else.",
  operations: "Releases payouts, matches repayments and answers chats.",
  auditor: "Read-only access to applications, ID checks, levels and staff.",
  admin: "Invites staff and manages their roles.",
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
  applications: ["loan_officer", "credit_manager", "auditor"],
  decideApplications: ["loan_officer", "credit_manager"],
  assignAnyone: ["credit_manager"],
  identityReviews: ["loan_officer", "credit_manager", "auditor"],
  identityDocuments: ["loan_officer", "credit_manager"],
  decideIdentity: ["loan_officer", "credit_manager"],
  staff: ["admin"],
  // Levels: limits and prices (ADR 0007, ADR 0032).
  limitPolicies: ["product_manager", "product_approver", "loan_officer", "credit_manager", "auditor"],
  draftLimitPolicies: ["product_manager"],
  approveLimitPolicies: ["product_approver"],
  borrowerLimits: ["loan_officer", "credit_manager", "auditor"],
  adjustLimits: ["credit_manager"],
  metrics: STAFF_ROLES,
} as const satisfies Record<string, readonly StaffRole[]>;

export type Area = keyof typeof ACCESS;

export function can(roles: readonly Role[], area: Area): boolean {
  return hasAny(roles, ACCESS[area]);
}
