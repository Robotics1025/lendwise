"use client";

import { Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, useRef, useState } from "react";

import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { breadcrumbsFor } from "@/lib/nav";
import { useRecordTitleFor } from "@/lib/record-title";

import { ConsoleSearch } from "./ConsoleSearch";
import { Notifications } from "./Notifications";
import { ThemeToggle } from "./ThemeToggle";

/**
 * The bar above every page: menu toggle, where you are (breadcrumbs), search and notifications.
 * On phones the breadcrumbs shrink to the page name and search opens in a row of its own.
 */
export function AppHeader() {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams()?.toString() ?? "";
  const recordTitle = useRecordTitleFor(pathname);
  const found = breadcrumbsFor(pathname, search);
  // On a detail page, show the record's name (set by the page) instead of its id.
  const crumbs = recordTitle && found.length > 1 ? [...found.slice(0, -1), { label: recordTitle }] : found;
  const [searching, setSearching] = useState(false);
  const phoneSearch = useRef<{ focus: () => void }>(null);

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur-md supports-[backdrop-filter]:bg-card/90">
      <div className="flex h-16 items-center gap-2.5 px-3 md:px-4 lg:h-20 lg:px-8">
        <SidebarTrigger className="-ml-1 size-9 pointer-coarse:size-11" />
        <Separator orientation="vertical" className="mx-1 data-vertical:h-5 data-vertical:self-center" />
        <Breadcrumb className="min-w-0 flex-1">
          <BreadcrumbList className="flex-nowrap">
            {crumbs.map((crumb, i) => {
              const last = i === crumbs.length - 1;
              return (
                <Fragment key={`${crumb.label}-${i}`}>
                  <BreadcrumbItem className={last ? "min-w-0" : "hidden md:inline-flex"}>
                    {last ? (
                      <BreadcrumbPage className="truncate font-semibold" data-testid="page-title">
                        {crumb.label}
                      </BreadcrumbPage>
                    ) : crumb.href ? (
                      <BreadcrumbLink asChild>
                        <Link href={crumb.href}>{crumb.label}</Link>
                      </BreadcrumbLink>
                    ) : (
                      <span>{crumb.label}</span>
                    )}
                  </BreadcrumbItem>
                  {last ? null : <BreadcrumbSeparator className="hidden md:block" />}
                </Fragment>
              );
            })}
          </BreadcrumbList>
        </Breadcrumb>
        <ConsoleSearch className="hidden w-72 md:block lg:w-80" />
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label={searching ? "Close search" : "Search"}
          aria-expanded={searching}
          onClick={() => {
            setSearching((s) => !s);
            requestAnimationFrame(() => phoneSearch.current?.focus());
          }}
        >
          {searching ? <X aria-hidden="true" /> : <Search aria-hidden="true" />}
        </Button>
        <ThemeToggle />
        <Notifications />
      </div>
      {searching ? (
        <div className="px-3 pb-3 md:hidden">
          <ConsoleSearch ref={phoneSearch} onDone={() => setSearching(false)} />
        </div>
      ) : null}
    </header>
  );
}
