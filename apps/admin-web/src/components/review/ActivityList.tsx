"use client";

import type { ActivityItem } from "@lendwise/api-types";
import { useCallback, useEffect, useState } from "react";

import { getActivity, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, humanise } from "@/lib/format";

import { EmptyState, ErrorState, LoadingState } from "../StateViews";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: ActivityItem[] };

/** Timeline from GET /v1/loan-applications/{id}/activity, oldest first (newest last). */
export function ActivityList({ applicationId, version }: { applicationId: string; version: number }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const fetchItems = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await getActivity(applicationId);
    setLoad(result.ok ? { kind: "loaded", items: result.data } : { kind: "error", error: result });
  }, [applicationId]);

  useEffect(() => {
    void fetchItems();
  }, [fetchItems, version]);

  if (load.kind === "loading") return <LoadingState label="Loading activity…" rows={3} />;
  if (load.kind === "error") return <ErrorState error={load.error} onRetry={() => void fetchItems()} title="Couldn't load the activity" />;
  if (load.items.length === 0) return <EmptyState icon="history" title="No activity yet" />;
  return (
    <ol className="relative space-y-5 border-l-2 border-line pl-6">
      {load.items.map((item, i) => (
        <li key={`${item.occurred_at}-${i}`} className="relative">
          <span aria-hidden="true" className="absolute -left-[1.95rem] top-1 size-3.5 rounded-full border-2 border-surface bg-brand-green-text" />
          <p className="font-semibold">{item.summary}</p>
          <p className="text-sm text-text-muted">
            {humanise(item.event_type.replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase())} · <time dateTime={item.occurred_at}>{formatDateTime(item.occurred_at)}</time>
            {item.actor_id ? (
              <>
                {" "}
                · <span className="font-mono">{item.actor_id}</span>
              </>
            ) : null}
          </p>
        </li>
      ))}
    </ol>
  );
}
