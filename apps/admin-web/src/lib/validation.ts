/**
 * Client-side checks for sign-in, set-password and invites, plus the post-sign-in redirect rule.
 * The backend enforces the same rules; these only give faster, clearer feedback.
 */

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

export function normaliseEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function emailError(raw: string): string | null {
  const value = raw.trim();
  if (!value) return "Enter a work email address.";
  if (!EMAIL.test(value)) return "Enter a valid email address, like name@lendwise.ug.";
  return null;
}

export function passwordError(password: string): string | null {
  if (!password) return "Enter a password.";
  if (password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use ${PASSWORD_MAX} characters or fewer.`;
  return null;
}

export function confirmError(password: string, confirmation: string): string | null {
  if (!confirmation) return "Type the password again.";
  if (password !== confirmation) return "The passwords don't match.";
  return null;
}

export function fullNameError(raw: string): string | null {
  const value = raw.trim();
  if (value.length < 2) return "Enter their full name.";
  if (value.length > 100) return "Use 100 characters or fewer.";
  return null;
}

/** Pages that must never be a post-sign-in destination (they would loop or confuse). */
const AUTH_PATHS = ["/signin", "/set-password"];

/**
 * Where to send someone after signing in. Only same-site relative paths are allowed, so a link
 * like /signin?next=https://evil.example cannot redirect anyone off the console.
 */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (AUTH_PATHS.some((path) => next === path || next.startsWith(`${path}/`) || next.startsWith(`${path}?`))) {
    return fallback;
  }
  return next;
}
