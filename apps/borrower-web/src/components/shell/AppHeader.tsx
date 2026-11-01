import Link from "next/link";
import { BRAND } from "@/content/brand";
import { Logo } from "../Logo";
import { ThemeToggle } from "../ThemeToggle";
import { AccountMenu } from "./AccountMenu";
import { PortalSearch } from "./PortalSearch";

/**
 * Top bar in the dark app frame: brand on phones (the side rail carries it on desktop), search,
 * and the profile menu. Phones get the theme button here; desktop has the switch in the rail.
 * On phones the search sits on its own row so it is never squeezed.
 */
export function AppHeader({ accountLabel, initials }: { accountLabel: string; initials: string }) {
  return (
    <header className="on-dark sticky top-0 z-30 bg-frame text-white lg:hidden">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:pl-2 lg:pr-6">
        <Link href="/" aria-label={`${BRAND.name} home`} className="shrink-0 rounded-button lg:hidden">
          <Logo className="text-white" />
        </Link>
        <PortalSearch className="hidden max-w-xl flex-1 sm:block" />
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle className="border-white/20 lg:hidden" />
          <AccountMenu accountLabel={accountLabel} initials={initials} />
        </div>
      </div>
      <div className="px-4 pb-3 sm:hidden">
        <PortalSearch />
      </div>
    </header>
  );
}
