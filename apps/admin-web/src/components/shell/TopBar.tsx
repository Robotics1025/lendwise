"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";

import { Icon } from "@/components/ui/Icon";

import { AccountMenu } from "./AccountMenu";
import { crumbsFor } from "./nav";
import { Notifications } from "./Notifications";

/** Figma "Navigation / Top bar": 98 px white bar; customer search on Overview, breadcrumb elsewhere. */
export function TopBar({ onMenu }: { onMenu: () => void }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const [query, setQuery] = useState("");
  const crumbs = crumbsFor(pathname);

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 bg-surface px-4 md:h-[98px] md:gap-6 md:px-8 xl:px-16">
      <button type="button" aria-label="Open the menu" className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl hover:bg-canvas lg:hidden" onClick={onMenu}>
        <Icon name="overview" />
      </button>
      {pathname === "/" ? (
        <form
          role="search"
          className="hidden h-[42px] w-full max-w-[360px] flex-1 items-center gap-3 rounded-full border border-line bg-surface px-3 focus-within:border-brand md:flex"
          onSubmit={(e) => {
            e.preventDefault();
            const q = query.trim();
            router.push(q ? `/customers?query=${encodeURIComponent(q)}` : "/customers");
          }}
        >
          <Icon name="search-normal" className="size-5 text-ink" />
          <input
            type="search"
            aria-label="Search customers"
            placeholder="Search customers..."
            value={query}
            onChange={(e) => setQuery(e.target.value.slice(0, 100))}
            className="min-w-0 flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-2 focus:outline-none focus-visible:outline-none"
          />
        </form>
      ) : crumbs ? (
        <nav aria-label="Breadcrumb" className="min-w-0">
          <ol className="flex items-center gap-2 text-sm">
            {crumbs.section !== crumbs.page ? (
              <>
                <li className="hidden text-ink-2 md:block">{crumbs.section}</li>
                <li aria-hidden="true" className="hidden md:block">
                  <Icon name="arrow-down" className="size-4 -rotate-90 text-ink" />
                </li>
              </>
            ) : null}
            <li aria-current="page" className="truncate font-medium text-ink">
              {crumbs.page}
            </li>
          </ol>
        </nav>
      ) : null}
      <div className="ml-auto flex shrink-0 items-center gap-3 sm:gap-6">
        <Notifications />
        <AccountMenu />
      </div>
    </header>
  );
}
