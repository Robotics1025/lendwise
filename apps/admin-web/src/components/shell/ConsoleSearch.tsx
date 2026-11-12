"use client";

import type { ApplicationView } from "@lendwise/api-types";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

import { listApplications } from "@/lib/client-api";
import { can, hasAny } from "@/lib/roles";
import { CUSTOMER_READERS, search, type SearchResult } from "@/lib/search";

import { Icon } from "../Icon";
import { useMe } from "./MeContext";

/**
 * Top-bar search over console pages and applications by id. A combobox: arrow keys move, Enter
 * opens, Escape closes; Ctrl/Cmd+K (or "/") focuses it. The open queue loads once, on first focus.
 */
export function ConsoleSearch({ className = "" }: { className?: string }) {
  const router = useRouter();
  const me = useMe();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [apps, setApps] = useState<ApplicationView[] | null>(null);
  const canApps = can(me.roles, "applications");
  const canCustomers = hasAny(me.roles, CUSTOMER_READERS);

  const results = search(query, me.roles, apps ?? [], canApps, canCustomers);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable]");
      const el = inputRef.current;
      // Only the copy on screen (desktop field or phone row) takes the shortcut.
      const visible = !!el && (typeof el.checkVisibility === "function" ? el.checkVisibility() : true);
      const commandK = event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey);
      if (visible && (commandK || (event.key === "/" && !typing))) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    function onPointer(event: PointerEvent) {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, []);

  async function loadApplications() {
    if (apps !== null || !canApps) return;
    setApps([]);
    const result = await listApplications({ status: "submitted,in_review", limit: 100 });
    if (result.ok) setApps(result.data.items);
  }

  function go(result: SearchResult) {
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
    router.push(result.href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (event.key === "Enter" && results[active]) {
      event.preventDefault();
      go(results[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  const showList = open && query.trim().length > 0;

  return (
    <div ref={boxRef} className={`relative ${className}`}>
      <label htmlFor={`${listId}-input`} className="sr-only">
        {canCustomers ? "Search customers, applications by id, or pages" : canApps ? "Search applications by id, or pages" : "Search pages"}
      </label>
      <Icon name="search" size={19} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
      <input
        ref={inputRef}
        id={`${listId}-input`}
        type="search"
        role="combobox"
        autoComplete="off"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
        placeholder={canCustomers ? "Search customers, applications, pages…" : canApps ? "Search applications by id, or pages…" : "Search pages…"}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          void loadApplications();
        }}
        onKeyDown={onKeyDown}
        className="h-11 w-full rounded-full border border-line bg-surface-raised pl-11 pr-24 text-[0.95rem] text-text shadow-[inset_0_1px_2px_rgb(7_33_60/0.04)] transition-[border-color,background-color,box-shadow] duration-200 placeholder:text-text-muted hover:border-text-muted/50 focus:border-brand-green-text focus:bg-surface focus:shadow-[0_0_0_4px_var(--mint-wash)] [&::-webkit-search-cancel-button]:hidden"
      />
      <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 items-center gap-1 text-xs text-text-muted sm:flex">
        <kbd className="rounded-[5px] bg-surface px-1.5 py-0.5 font-sans ring-1 ring-line">Ctrl</kbd>
        <kbd className="rounded-[5px] bg-surface px-1.5 py-0.5 font-sans ring-1 ring-line">K</kbd>
      </span>
      <ul
        id={listId}
        role="listbox"
        aria-label="Search results"
        hidden={!showList}
        className="menu-pop absolute left-0 right-0 top-full z-40 mt-2 max-h-[70dvh] overflow-auto rounded-[14px] border border-line bg-surface p-2 text-text shadow-3"
      >
        {showList && results.length === 0 ? (
          <li role="option" aria-selected="false" aria-disabled="true" className="px-3 py-4 text-sm text-text-muted">
            No results for “{query.trim()}”.
          </li>
        ) : null}
        {showList
          ? results.map((result, i) => (
              <li
                key={`${result.group}-${result.href}-${i}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onPointerMove={() => setActive(i)}
                onClick={() => go(result)}
                className={`flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-button px-3 py-2 ${i === active ? "bg-mint-wash" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{result.title}</span>
                  <span className="block truncate text-xs text-text-muted">
                    {result.group}
                    {result.detail ? ` · ${result.detail}` : ""}
                  </span>
                </span>
                <Icon name="chevron-right" size={18} className="shrink-0 text-text-muted" />
              </li>
            ))
          : null}
      </ul>
    </div>
  );
}
