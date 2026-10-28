"use client";

import { useState } from "react";

import { navigateHard } from "@/lib/navigate";

import { Icon } from "../Icon";

export function SignOutButton({ label = "Log out", className = "btn-secondary w-full" }: { label?: string; className?: string }) {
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
          navigateHard("/signin");
        }
      }}
    >
      <Icon name="log-out" size={18} />
      {pending ? "Logging out…" : label}
    </button>
  );
}
