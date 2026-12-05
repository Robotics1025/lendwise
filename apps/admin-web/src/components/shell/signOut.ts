import { confirmAction, working } from "@/lib/alerts";
import { setFlash } from "@/lib/flash";
import { navigateHard } from "@/lib/navigate";

/** Asks first, shows "Signing you out…", then lands on the sign-in page with a goodbye message. */
export async function signOut(): Promise<void> {
  if (!(await confirmAction("Log out?", "You will need your email and password to sign in again.", "Log out"))) return;
  await working("Signing you out…", async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // The cookie is cleared server-side when reachable; either way we leave the console.
    }
    return { ok: true };
  });
  setFlash("signed-out");
  navigateHard("/signin");
}
