"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import { signOut } from "./AccountMenu";

/** A full-width "Sign out" button, for pages outside the console shell (such as "not staff"). */
export function SignOutButton({ label = "Sign out" }: { label?: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="outline"
      size="lg"
      className="w-full"
      disabled={pending}
      onClick={() => {
        setPending(true);
        void signOut();
      }}
    >
      <LogOut aria-hidden="true" />
      {pending ? "Signing out…" : label}
    </Button>
  );
}
