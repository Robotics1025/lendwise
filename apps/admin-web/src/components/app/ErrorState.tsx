"use client";

import { CircleAlert, RotateCw } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ApiFailure } from "@/lib/client-api";

/**
 * What went wrong, in staff language, with the way out: Retry, or Sign in again when the session
 * ended. 403 and 404 get no Retry (trying again will not help).
 */
export function ErrorState({ error, onRetry, title = "Couldn't load this" }: { error: ApiFailure; onRetry?: () => void; title?: string }) {
  const pathname = usePathname() ?? "/";
  const signedOut = error.status === 401;
  return (
    <Alert variant="destructive" className="py-4">
      <CircleAlert aria-hidden="true" />
      <AlertTitle className="font-semibold">{title}</AlertTitle>
      <AlertDescription className="grid gap-3">
        <p>
          {error.message}
          {error.detail && error.status < 500 && error.status !== 401 ? ` (${error.detail})` : ""}
        </p>
        {signedOut ? (
          <Button asChild size="sm" className="justify-self-start">
            <Link href={`/signin?next=${encodeURIComponent(pathname)}`}>Sign in again</Link>
          </Button>
        ) : onRetry && error.status !== 403 && error.status !== 404 ? (
          <Button variant="outline" size="sm" className="justify-self-start" onClick={onRetry}>
            <RotateCw aria-hidden="true" />
            Retry
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}
