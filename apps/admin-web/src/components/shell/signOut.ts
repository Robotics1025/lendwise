import { navigateHard } from "@/lib/navigate";

export async function signOut(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } finally {
    navigateHard("/signin");
  }
}
