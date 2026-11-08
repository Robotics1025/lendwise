/** A Uganda mobile number as people type it, in the form Firebase needs; null if it isn't one. */
export function internationalPhone(raw: string): string | null {
  let digits = raw.replace(/[\s-]/g, "");
  if (digits.startsWith("07")) digits = `+256${digits.slice(1)}`;
  else if (digits.startsWith("256")) digits = `+${digits}`;
  return /^\+2567\d{8}$/.test(digits) ? digits : null;
}

const WELCOME_KEY = "lw_welcome_seen";

/** Whether this browser has shown the welcome and location step. Storage may be unavailable. */
export function welcomeSeen(): boolean {
  try {
    return window.localStorage.getItem(WELCOME_KEY) !== null;
  } catch {
    return true;
  }
}

export function markWelcomeSeen(): void {
  try {
    window.localStorage.setItem(WELCOME_KEY, "true");
  } catch {
    // Only means the welcome may show again.
  }
}
