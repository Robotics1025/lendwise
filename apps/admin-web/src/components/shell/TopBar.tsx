"use client";

import Link from "next/link";

import { can } from "@/lib/roles";

import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { AccountMenu } from "./AccountMenu";
import { ConsoleSearch } from "./ConsoleSearch";
import { useMe } from "./MeContext";
import { MobileNav } from "./MobileNav";
import { Notifications } from "./Notifications";

/**
 * Top bar in the sidebar's colour: menu and brand on phones, a wide search (Ctrl/Cmd+K), then
 * notifications, settings and the account menu. On phones the search gets its own row.
 */
export function TopBar() {
  const me = useMe();
  return (
    <header className="on-dark sticky top-0 z-30 bg-shell text-white">
      <div className="flex h-[72px] items-center gap-2 px-3 sm:px-6">
        <MobileNav />
        <Link href="/" className="min-w-0 shrink rounded-[6px] lg:hidden">
          <Logo className="text-white" tag={false} />
          <span className="sr-only"> console home</span>
        </Link>
        <ConsoleSearch className="hidden max-w-xl flex-1 sm:block" />
        <div className="ml-auto flex items-center gap-1">
          <Notifications />
          {can(me.roles, "staff") ? (
            <Link href="/staff" className="hidden size-11 items-center justify-center rounded-[6px] hover:bg-shell-hover sm:flex">
              <Icon name="settings" size={22} />
              <span className="sr-only">Settings: staff and roles</span>
            </Link>
          ) : null}
          <AccountMenu />
        </div>
      </div>
      <div className="px-3 pb-3 sm:hidden">
        <ConsoleSearch />
      </div>
    </header>
  );
}
