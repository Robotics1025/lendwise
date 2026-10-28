"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Icon } from "../Icon";

export function SignOutButton({ label = "Log out", className = "btn-secondary w-full" }: { label?: string; className?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  return (
    <button
      type="button"
      className={className}
      disabled={pending}
      onClick={async () => {
        setPending(true);
        try {
          await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
        } finally {
          router.push("/signin");
          router.refresh();
        }
      }}
    >
      <Icon name="log-out" size={18} />
      {pending ? "Logging out…" : label}
    </button>
  );
}
