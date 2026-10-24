"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { ApplicationView } from "@/lib/api-types";
import { getApplication } from "@/lib/client-api";
import { formatDateTime, formatTerm } from "@/lib/format";
import { formatUGX } from "@/lib/money";
import { readRecentApplications } from "@/lib/recent-applications";
import { StatusBadge } from "./StatusBadge";

type Row =
  | { id: string; kind: "loading" }
  | { id: string; kind: "loaded"; data: ApplicationView }
  | { id: string; kind: "error"; message: string };

export function ApplicationsList({ borrowerId }: { borrowerId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    const saved = readRecentApplications(borrowerId);
    setRows(saved.map((s) => ({ id: s.id, kind: "loading" })));
    saved.forEach(async ({ id }) => {
      const result = await getApplication(id);
      if (cancelled) return;
      setRows((current) =>
        (current ?? []).map((row): Row => {
          if (row.id !== id) return row;
          return result.ok
            ? { id, kind: "loaded", data: result.data }
            : { id, kind: "error", message: result.message };
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [borrowerId]);

  if (rows === null) return <p className="hint">Loading…</p>;

  if (rows.length === 0) {
    return (
      <div className="card">
        <p>No applications saved in this browser yet.</p>
        <p className="mt-3">
          <Link href="/apply" className="link">
            Apply for a loan
          </Link>
        </p>
      </div>
    );
  }

  return (
    <ul className="space-y-3" aria-live="polite">
      {rows.map((row) => (
        <li key={row.id} className="card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link href={`/applications/${encodeURIComponent(row.id)}`} className="link font-semibold">
              {row.kind === "loaded"
                ? `${formatUGX(row.data.amount)} over ${formatTerm(row.data.term_months)}`
                : `Application ${row.id}`}
            </Link>
            {row.kind === "loaded" ? <StatusBadge status={row.data.status} /> : null}
          </div>
          {row.kind === "loaded" ? (
            <p className="hint mt-1">Submitted {formatDateTime(row.data.submitted_at)}</p>
          ) : null}
          {row.kind === "loading" ? <p className="hint mt-1">Checking status…</p> : null}
          {row.kind === "error" ? <p className="field-error mt-1">{row.message}</p> : null}
        </li>
      ))}
    </ul>
  );
}
