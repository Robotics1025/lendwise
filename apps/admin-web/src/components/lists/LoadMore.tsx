"use client";

import { Loader2 } from "lucide-react";

import { ErrorState } from "@/components/app/ErrorState";
import { Button } from "@/components/ui/button";
import type { ApiFailure } from "@/lib/client-api";

/**
 * Under a list whose API pages by offset or cursor: how many rows are loaded and a "Load more"
 * button while the backend has more. Search and filters that run in the browser cover the loaded
 * rows only, so the line says so.
 */
export function LoadMore({ loaded, hasMore, busy, error, onMore, noun }: { loaded: number; hasMore: boolean; busy: boolean; error: ApiFailure | null; onMore: () => void; noun: string }) {
  if (!hasMore && !error) return null;
  return (
    <div className="grid gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {loaded} {noun} loaded so far. Filters and search cover these only.
        </p>
        {hasMore ? (
          <Button variant="outline" onClick={onMore} disabled={busy} aria-busy={busy || undefined} className="sm:w-auto">
            {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            Load more
          </Button>
        ) : null}
      </div>
      {error ? <ErrorState error={error} onRetry={onMore} title="Couldn't load more" /> : null}
    </div>
  );
}
