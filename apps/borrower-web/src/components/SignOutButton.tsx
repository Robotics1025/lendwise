"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await fetch("/api/dev-session", { method: "DELETE" });
        } finally {
          router.push("/dev-sign-in");
          router.refresh();
        }
      }}
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
