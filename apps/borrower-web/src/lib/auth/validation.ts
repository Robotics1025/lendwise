/**
 * Client-side checks for sign-up, sign-in and onboarding. The backend enforces the same rules
 * (docs/api/mvp-contract.md, "Accounts and sign-in"); these only give faster, clearer feedback.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function emailError(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "Enter your email address.";
  if (!EMAIL.test(value)) return "Enter a valid email address, like name@example.com.";
  return null;
}

export function passwordError(password: string): string | null {
  if (!password) return "Enter a password.";
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use ${PASSWORD_MAX} characters or fewer.`;
  return null;
}

export function confirmError(password: string, confirmation: string): string | null {
  if (!confirmation) return "Type your password again.";
  if (password !== confirmation) return "The passwords don't match.";
  return null;
}

export function fullNameError(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "Enter your full name.";
  if (value.length < 2) return "Enter your full name as it appears on your national ID.";
  if (value.length > 100) return "Use 100 characters or fewer.";
  return null;
}

/**
 * A Ugandan mobile number in the backend's format `2567XXXXXXXX`, or null. Accepts the ways
 * people type it: 0772…, +256 772…, 256772…, 772….
 */
export function normaliseUgMobile(raw: string): string | null {
  const digits = raw.replace(/[\s()-]/g, "").replace(/^\+/, "");
  if (!/^\d+$/.test(digits)) return null;
  let national: string;
  if (digits.startsWith("256")) national = digits.slice(3);
  else if (digits.startsWith("0")) national = digits.slice(1);
  else national = digits;
  return /^7\d{8}$/.test(national) ? `256${national}` : null;
}

/** Pages that must never be a post-sign-in destination (they would loop or confuse). */
const AUTH_PATHS = ["/signin", "/signup", "/verify-email"];

/**
 * Where to send someone after signing in. Only same-site relative paths are allowed, so a link
 * like /signin?next=https://evil.example cannot redirect anyone off the portal.
 */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (AUTH_PATHS.some((path) => next === path || next.startsWith(`${path}/`) || next.startsWith(`${path}?`))) {
    return fallback;
  }
  return next;
}
