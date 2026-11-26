"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import { PersonCell } from "@/components/app/DataTable";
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

/**
 * One borrower's name, for a table cell: only rows on screen render, so a page of a table looks up
 * at most its own rows (25 or fewer). `undefined` while loading, `null` when unknown.
 */
export function useBorrowerName(id: string, enabled = true): string | null | undefined {
  const [name, setName] = useState<{ id: string; name: string | null } | null>(() => (cache.has(id) ? { id, name: cache.get(id) ?? null } : null));
  useEffect(() => {
    if (!enabled || !id) return;
    let live = true;
    void lookup(id).then((found) => {
      if (live) setName({ id, name: found });
    });
    return () => {
      live = false;
    };
  }, [id, enabled]);
  return name?.id === id ? name.name : undefined;
}

/**
 * A borrower in a table row: initials, the name (or the short id until it is known) and a grey
 * line under it. Links to the customer page for roles that may open it.
 */
export function BorrowerCell({ id, detail, canOpen, link = true }: { id: string; detail?: ReactNode; canOpen: boolean; link?: boolean }) {
  const name = useBorrowerName(id, canOpen);
  return <PersonCell name={name || shortId(id)} detail={detail} href={canOpen && link ? `/customers/${encodeURIComponent(id)}` : undefined} />;
}

/** The borrower's name for a sentence or title, or the short id. */
export function BorrowerName({ id, canOpen }: { id: string; canOpen: boolean }) {
  const name = useBorrowerName(id, canOpen);
  const text = name || shortId(id);
  if (!canOpen) return <span title={id}>{text}</span>;
  return (
    <Link href={`/customers/${encodeURIComponent(id)}`} title={id} className="font-medium text-foreground underline-offset-4 hover:underline">
      {text}
    </Link>
  );
}
