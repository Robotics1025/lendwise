/**
 * "My applications" is a per-browser list of application ids the borrower submitted here.
 * LIMITATION: the backend has no list endpoint yet, so applications submitted from another
 * browser/device, or after clearing site data, will not appear. localStorage is a
 * convenience only, never the source of truth: each entry is re-fetched from the backend.
 */

const PREFIX = "borrower-web:applications:";
const MAX_ENTRIES = 50;

export interface RecentApplication {
  id: string;
  savedAt: string;
}

function storageKey(borrowerId: string): string {
  return `${PREFIX}${borrowerId}`;
}

export function readRecentApplications(borrowerId: string): RecentApplication[] {
  try {
    const raw = window.localStorage.getItem(storageKey(borrowerId));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is RecentApplication =>
        typeof entry === "object" &&
        entry !== null &&
        typeof (entry as RecentApplication).id === "string" &&
        typeof (entry as RecentApplication).savedAt === "string",
    );
  } catch {
    return [];
  }
}

export function rememberApplication(borrowerId: string, id: string): void {
  try {
    const existing = readRecentApplications(borrowerId).filter((e) => e.id !== id);
    const next = [{ id, savedAt: new Date().toISOString() }, ...existing].slice(0, MAX_ENTRIES);
    window.localStorage.setItem(storageKey(borrowerId), JSON.stringify(next));
  } catch {
    // Storage unavailable (private mode, quota): the list is a convenience only.
  }
}

export function forgetApplication(borrowerId: string, id: string): void {
  try {
    const next = readRecentApplications(borrowerId).filter((e) => e.id !== id);
    window.localStorage.setItem(storageKey(borrowerId), JSON.stringify(next));
  } catch {
    // ignore
  }
}
