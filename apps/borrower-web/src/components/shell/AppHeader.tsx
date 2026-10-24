import Link from "next/link";
import { BRAND } from "@/content/brand";
import { Logo } from "../Logo";
import { ThemeToggle } from "../ThemeToggle";
import { AccountMenu } from "./AccountMenu";
import { PortalSearch } from "./PortalSearch";

/**
 * Light top bar: brand on phones (the side rail carries it on desktop), search, theme and profile.
 * On phones the search sits on its own row under the brand so it is never squeezed.
 */
export function AppHeader({ accountLabel, initials }: { accountLabel: string; initials: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label={`${BRAND.name} home`} className="shrink-0 rounded-button lg:hidden">
          <Logo />
        </Link>
        <PortalSearch className="hidden max-w-xl flex-1 sm:block" />
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <AccountMenu accountLabel={accountLabel} initials={initials} />
        </div>
      </div>
      <div className="px-4 pb-3 sm:hidden">
        <PortalSearch />
      </div>
    </header>
  );
}
