import { CircleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { AuthShell } from "@/components/auth/AuthShell";
import { SetPasswordForm } from "@/components/auth/SetPasswordForm";
import { Alert, AlertDescription } from "@/components/ui/alert";

export const metadata: Metadata = { title: "Choose your password" };
export const dynamic = "force-dynamic";

/** Invite tokens are URL-safe; anything else is a broken link (the backend still has the final word). */
const TOKEN = /^[A-Za-z0-9_.~-]{16,512}$/;

type SearchParams = Promise<{ token?: string | string[] }>;

export default async function SetPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).token;
  const token = typeof raw === "string" && TOKEN.test(raw) ? raw : null;
  return (
    <AuthShell
      title="Choose your password"
      description={token ? "You were invited to the LendWise staff console. Set a password to finish." : undefined}
      footer={
        <p>
          Already set up?{" "}
          <Link href="/signin" className="font-medium text-foreground underline underline-offset-4 hover:no-underline">
            Sign in
          </Link>
        </p>
      }
    >
      {token ? (
        <SetPasswordForm token={token} />
      ) : (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>This link is incomplete. Open the invite link from your email again, or ask a LendWise admin for a new invite.</AlertDescription>
        </Alert>
      )}
    </AuthShell>
  );
}
