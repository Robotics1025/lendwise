"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { shortId } from "@/lib/servicing";
import { getCustomer } from "@/lib/servicing-api";

/**
 * Loan, payment and collection rows carry only `borrower_id`; the API has no batch name lookup.
 * Names for the rows on screen are read one customer at a time (at most `MAX_LOOKUPS` per render)
 * and kept for the session. A failed lookup leaves the short id.
 */
const MAX_LOOKUPS = 25;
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

/** Test hook: forget names between tests. */
export function clearBorrowerNames() {
  cache.clear();
  inflight.clear();
}

/** Remember a name already known (e.g. from a customer search). */
export function rememberBorrowerName(id: string, name: string | null) {
  cache.set(id, name);
}

export function useBorrowerNames(ids: readonly string[], enabled = true): Record<string, string | null> {
  const key = [...new Set(ids)].slice(0, MAX_LOOKUPS).join("|");
  const [names, setNames] = useState<Record<string, string | null>>({});
  useEffect(() => {
    if (!enabled || !key) return;
    let live = true;
    const wanted = key.split("|");
    void Promise.all(wanted.map(async (id) => [id, await lookup(id)] as const)).then((pairs) => {
      if (live) setNames((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    });
    return () => {
      live = false;
    };
  }, [key, enabled]);
  return names;
}

/** Borrower name (or short id) linking to the Customer 360 page. */
export function BorrowerLink({ id, name, canOpen = true }: { id: string; name?: string | null; canOpen?: boolean }) {
  const text = name || shortId(id);
  const inner = (
    <>
      <span className={name ? "font-semibold" : "font-mono text-xs"}>{text}</span>
      {name ? <span className="sr-only"> (borrower {id})</span> : null}
    </>
  );
  if (!canOpen) return <span title={id}>{inner}</span>;
  return (
    <Link href={`/customers/${encodeURIComponent(id)}`} title={id} className="inline-flex min-h-6 items-center text-text underline-offset-2 hover:underline">
      {inner}
    </Link>
  );
}
