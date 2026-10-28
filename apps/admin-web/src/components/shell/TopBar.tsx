import Link from "next/link";

import { BRAND } from "@/lib/brand";

import { Logo } from "../Logo";
import { ThemeToggle } from "../ThemeToggle";
import { AccountMenu } from "./AccountMenu";
import { ConsoleSearch } from "./ConsoleSearch";
import { MobileNav } from "./MobileNav";

/**
 * Dark top bar of the frame: menu and brand on phones (the sidebar carries them on desktop),
 * search, and the account menu. On phones the search gets its own row so it is never squeezed.
 */
export function TopBar() {
  return (
    <header className="on-dark sticky top-0 z-30 bg-frame text-white lg:static">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:pl-2 lg:pr-6">
        <MobileNav />
        <Link href="/" aria-label={`${BRAND.name} console home`} className="min-w-0 shrink rounded-button lg:hidden">
          <Logo className="text-white" tag={false} />
        </Link>
        <ConsoleSearch className="hidden max-w-xl flex-1 sm:block" />
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle className="border-white/20 lg:hidden" />
          <AccountMenu />
        </div>
      </div>
      <div className="px-4 pb-3 sm:hidden">
        <ConsoleSearch />
      </div>
    </header>
  );
}
