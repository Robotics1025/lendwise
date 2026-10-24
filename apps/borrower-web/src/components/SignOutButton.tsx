"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "./Icon";

export function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary w-full"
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
      <Icon name="log-out" size={18} />
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
