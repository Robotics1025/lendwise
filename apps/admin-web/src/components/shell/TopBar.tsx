"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { pageTitle } from "@/lib/nav";
import { can } from "@/lib/roles";

import { Icon } from "../Icon";
import { AccountMenu } from "./AccountMenu";
import { ConsoleSearch } from "./ConsoleSearch";
import { useMe } from "./MeContext";
import { MobileNav } from "./MobileNav";
import { Notifications } from "./Notifications";
import { ThemeSwitch } from "./ThemeSwitch";

/**
 * Frosted top bar over the canvas: menu (phones), the current page's name, a search box
 * (Ctrl/Cmd+K; customers, applications and pages), the day/night switch, notifications, settings
 * and the account menu. On phones the search gets its own row.
 */
export function TopBar() {
  const me = useMe();
  const pathname = usePathname() ?? "/";
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-[var(--topbar)] text-text backdrop-blur-xl backdrop-saturate-150">
      <div className="flex h-16 items-center gap-2 px-3 sm:px-6 lg:px-8">
        <MobileNav />
        <p className="min-w-0 truncate text-base font-semibold tracking-tight sm:text-lg" data-testid="topbar-title">
          {pageTitle(pathname)}
        </p>
        <ConsoleSearch className="ml-auto hidden w-full max-w-md md:block" />
        <div className="ml-auto flex shrink-0 items-center gap-1 md:ml-2">
          <ThemeSwitch className="mr-1" />
          <Notifications />
          {can(me.roles, "staff") ? (
            <Link href="/staff" className="hidden size-11 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-raised hover:text-text sm:flex">
              <Icon name="settings" size={21} />
              <span className="sr-only">Settings: staff and roles</span>
            </Link>
          ) : null}
          <AccountMenu />
        </div>
      </div>
      <div className="px-3 pb-3 md:hidden">
        <ConsoleSearch />
      </div>
    </header>
  );
}
