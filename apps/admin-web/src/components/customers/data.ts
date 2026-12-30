"use client";

import type { BorrowerLimitView, CustomerSummary } from "@lendwise/api-types";
import { useCallback, useEffect, useState } from "react";

import { getBorrowerLimit, type ApiFailure } from "@/lib/client-api";
import { shortId } from "@/lib/servicing";
import { listCustomers } from "@/lib/servicing-api";

export const customerRef = (id: string) => `CU-${shortId(id).toUpperCase()}`;

export type CustomersLoad = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: CustomerSummary[]; capped: boolean };

/** Every customer, newest first, read 100 at a time up to 2,000 (the API has no counts). */
export function useAllCustomers() {
  const [load, setLoad] = useState<CustomersLoad>({ kind: "loading" });
  const fetchAll = useCallback(async () => {
    setLoad({ kind: "loading" });
    const items: CustomerSummary[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 20; i++) {
      const r = await listCustomers({ cursor, limit: 100 });
      if (!r.ok) return setLoad({ kind: "error", error: r });
      items.push(...r.data.items);
      cursor = r.data.next_cursor;
      if (!cursor) return setLoad({ kind: "loaded", items, capped: false });
    }
    setLoad({ kind: "loaded", items, capped: true });
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);
  return { load, fetchAll };
}

const limits = new Map<string, Promise<BorrowerLimitView | null>>();
export function useBorrowerLimit(id: string): BorrowerLimitView | null | undefined {
  const [value, setValue] = useState<BorrowerLimitView | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    const existing = limits.get(id);
    const p =
      existing ??
      getBorrowerLimit(id).then((r) => {
        if (!r.ok) {
          limits.delete(id);
          return null;
        }
        return r.data;
      });
    if (!existing) limits.set(id, p);
    void p.then((v) => live && setValue(v));
    return () => {
      live = false;
    };
  }, [id]);
  return value;
}
