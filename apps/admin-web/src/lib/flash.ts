/** A one-time message carried across a full page load (sign-in and sign-out reload the app). */
export type Flash = "signed-in" | "signed-out" | "password-set";
const KEY = "lw.flash";

export function setFlash(flash: Flash): void {
  try {
    sessionStorage.setItem(KEY, flash);
  } catch {
    // Private mode without storage: the message is simply skipped.
  }
}

export function takeFlash(): Flash | null {
  try {
    const value = sessionStorage.getItem(KEY) as Flash | null;
    sessionStorage.removeItem(KEY);
    return value;
  } catch {
    return null;
  }
}
