/**
 * View ids shared by server pages (to validate ?view= / ?status=) and client components. Kept out
 * of "use client" modules: a server component importing from one gets client references, not values.
 */
export const QUEUE_VIEWS = ["open", "late", "mine", "unassigned", "due", "decided"] as const;
export type QueueView = (typeof QUEUE_VIEWS)[number];

export const IDENTITY_TAB_IDS = ["pending", "verified", "rejected"] as const;
export type IdentityTab = (typeof IDENTITY_TAB_IDS)[number];

export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}
