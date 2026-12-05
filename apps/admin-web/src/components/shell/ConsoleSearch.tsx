"use client";

import type { ApplicationView } from "@lendwise/api-types";
import { ChevronRight, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";

import { listApplications } from "@/lib/client-api";
import { can, hasAny } from "@/lib/roles";
import { CUSTOMER_READERS, search, type SearchResult } from "@/lib/search";
import { cn } from "@/lib/utils";

import { useMe } from "./MeContext";

/**
 * Header search over console pages, applications by id and customers. A combobox: arrow keys
 * move, Enter opens, Escape closes; Ctrl/Cmd+K (or "/") focuses it. The open queue loads once, on
 * first focus. The ref exposes focus() so the phone header's search button can open it.
 */
export const ConsoleSearch = forwardRef<{ focus: () => void }, { className?: string; onDone?: () => void }>(function ConsoleSearch({ className, onDone }, ref) {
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
  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }), []);

  const results = search(query, me.roles, apps ?? [], canApps, canCustomers);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest("input, textarea, select, [contenteditable]");
      const el = inputRef.current;
      // Only the copy on screen takes the shortcut.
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
    onDone?.();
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
      onDone?.();
    }
  }

  const showList = open && query.trim().length > 0;
  const placeholder = canCustomers ? "Search customers, applications" : canApps ? "Search applications, pages" : "Search pages";

  return (
    <div ref={boxRef} className={cn("relative", className)}>
      <label htmlFor={`${listId}-input`} className="sr-only">
        {canCustomers ? "Search customers, applications by id, or pages" : canApps ? "Search applications by id, or pages" : "Search pages"}
      </label>
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-foreground" />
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
        placeholder={`${placeholder}…`}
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
        className="h-[42px] w-full rounded-full border border-input bg-card pl-11 pr-16 text-xs text-foreground shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground hover:border-input focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 pointer-coarse:h-11 [&::-webkit-search-cancel-button]:hidden"
      />
      <kbd
        aria-hidden="true"
        className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 items-center gap-0.5 rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[0.7rem] font-medium text-muted-foreground sm:flex"
      >
        Ctrl K
      </kbd>
      <ul
        id={listId}
        role="listbox"
        aria-label="Search results"
        hidden={!showList}
        className="absolute left-0 right-0 top-full z-50 mt-2 max-h-[70dvh] overflow-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg animate-in fade-in-0 zoom-in-95"
      >
        {showList && results.length === 0 ? (
          <li role="option" aria-selected="false" aria-disabled="true" className="px-3 py-4 text-sm text-muted-foreground">
            Nothing matches “{query.trim()}”.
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
                className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2 text-sm", i === active && "bg-accent text-accent-foreground")}
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{result.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {result.group}
                    {result.detail ? `, ${result.detail}` : ""}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
              </li>
            ))
          : null}
      </ul>
    </div>
  );
});
