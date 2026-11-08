/** A Uganda mobile number as people type it, in the form Firebase needs; null if it isn't one. */
export function internationalPhone(raw: string): string | null {
  let digits = raw.replace(/[\s-]/g, "");
  if (digits.startsWith("07")) digits = `+256${digits.slice(1)}`;
  else if (digits.startsWith("256")) digits = `+${digits}`;
  return /^\+2567\d{8}$/.test(digits) ? digits : null;
}

/** Why a PIN would be refused, matching the backend's rule; null when it is acceptable. */
export function pinProblem(pin: string): string | null {
  if (!/^\d{4}$/.test(pin)) return "Enter exactly 4 digits.";
  const digits = "0123456789";
  if (new Set(pin).size === 1 || digits.includes(pin) || [...digits].reverse().join("").includes(pin)) {
    return "That PIN is too easy to guess. Choose another.";
  }
  return null;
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
