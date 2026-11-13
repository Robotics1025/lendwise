"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

/**
 * Lets a detail page tell the header what the record is called ("Sarah Namutebi" instead of
 * "loan-2033"). The page calls `useRecordTitle(path, name)`; the header reads it with
 * `useRecordTitleFor(pathname)` and falls back to the id from the URL until the name arrives.
 */
let titles: Record<string, string> = {};
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRecordTitle(path: string, title: string | null | undefined) {
  useEffect(() => {
    if (!title) return;
    titles = { ...titles, [path]: title };
    emit();
    return () => {
      const rest = { ...titles };
      delete rest[path];
      titles = rest;
      emit();
    };
  }, [path, title]);
}

export function useRecordTitleFor(path: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => titles[path] ?? null,
    () => null,
  );
}

/** Test hook. */
export function resetRecordTitles() {
  titles = {};
  emit();
}

/** Drop-in for detail pages: `<RecordTitle title={name} />` names the current URL in the header. */
export function RecordTitle({ title }: { title: string | null | undefined }) {
  useRecordTitle(usePathname() ?? "", title);
  return null;
}
