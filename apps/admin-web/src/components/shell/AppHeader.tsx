"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment } from "react";

import { Icon } from "@/components/lw/Icon";
import { Button } from "@/components/ui/button";
import { useSidebar } from "@/components/ui/sidebar";
import { breadcrumbsFor } from "@/lib/nav";
import { useRecordTitleFor } from "@/lib/record-title";

import { AccountMenu } from "./AccountMenu";
import { ConsoleSearch } from "./ConsoleSearch";
import { Notifications } from "./Notifications";

/**
 * The white top bar (Figma "Navigation / Top bar", 98 px): the customer search on Overview, the
 * breadcrumb trail elsewhere, then notifications and the signed-in profile.
 */
export function AppHeader() {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams()?.toString() ?? "";
  const recordTitle = useRecordTitleFor(pathname);
  const found = breadcrumbsFor(pathname, search);
  const crumbs = recordTitle && found.length > 1 ? [...found.slice(0, -1), { label: recordTitle }] : found;
  const { toggleSidebar } = useSidebar();

  return (
    <header className="sticky top-0 z-20 bg-card">
      <div className="flex h-20 items-center gap-4 px-4 md:px-8 lg:h-[98px] lg:px-16">
        <Button variant="ghost" size="icon" className="-ml-2 md:hidden" aria-label="Open the menu" onClick={toggleSidebar}>
          <Menu aria-hidden="true" />
        </Button>
        {pathname === "/" ? (
          <ConsoleSearch className="hidden w-[360px] max-w-full md:block" />
        ) : (
          <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
            <ol className="flex items-center gap-3 text-sm">
              {crumbs.map((crumb, i) => {
                const last = i === crumbs.length - 1;
                return (
                  <Fragment key={`${crumb.label}-${i}`}>
                    <li className={last ? "min-w-0 truncate font-medium text-foreground" : "hidden shrink-0 text-muted-foreground md:block"}>
                      {last ? (
                        <span aria-current="page" data-testid="page-title">
                          {crumb.label}
                        </span>
                      ) : crumb.href ? (
                        <Link href={crumb.href} className="hover:text-foreground">
                          {crumb.label}
                        </Link>
                      ) : (
                        crumb.label
                      )}
                    </li>
                    {last ? null : (
                      <li aria-hidden="true" className="hidden md:block">
                        <Icon name="arrow-down" className="size-4 -rotate-90 text-foreground" />
                      </li>
                    )}
                  </Fragment>
                );
              })}
            </ol>
          </nav>
        )}
        <div className="ml-auto flex items-center gap-6">
          <Notifications />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
