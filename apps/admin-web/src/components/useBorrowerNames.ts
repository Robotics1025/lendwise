"use client";

import { useEffect, useState } from "react";

import { getCustomer } from "@/lib/servicing-api";

/**
 * Loan, payment and application rows carry only `borrower_id`; the API has no batch name lookup,
 * so names are read one customer at a time (at most 60 per render) and kept for the session.
 */
const MAX = 60;
const cache = new Map<string, string | null>();
const inflight = new Map<string, Promise<string | null>>();

function lookup(id: string): Promise<string | null> {
  const known = cache.get(id);
  if (known !== undefined) return Promise.resolve(known);
  let p = inflight.get(id);
  if (!p) {
    p = getCustomer(id).then((r) => {
      const name = r.ok ? (r.data.full_name ?? null) : null;
      if (r.ok || r.status === 404) cache.set(id, name);
      inflight.delete(id);
      return name;
    });
    inflight.set(id, p);
  }
  return p;
}

export function clearBorrowerNames() {
  cache.clear();
  inflight.clear();
}

export function useBorrowerNames(ids: readonly string[]): Record<string, string | null> {
  const key = [...new Set(ids)].slice(0, MAX).join("|");
  const [names, setNames] = useState<Record<string, string | null>>({});
  useEffect(() => {
    if (!key) return;
    let live = true;
    void Promise.all(key.split("|").map(async (id) => [id, await lookup(id)] as const)).then((pairs) => {
      if (live) setNames((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    });
    return () => {
      live = false;
    };
  }, [key]);
  return names;
}
