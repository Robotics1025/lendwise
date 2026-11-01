"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "@/lib/toast";

import { Icon } from "./Icon";
import { Spinner } from "./Spinner";

export function SignOutButton({ label = "Sign out", className = "btn-secondary w-full" }: { label?: string; className?: string }) {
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
          toast.success("Logged out", "See you soon.");
          router.push("/signin");
          router.refresh();
        }
      }}
    >
      {pending ? <Spinner /> : <Icon name="log-out" size={18} />}
      {pending ? "Signing out…" : label}
    </button>
  );
}
