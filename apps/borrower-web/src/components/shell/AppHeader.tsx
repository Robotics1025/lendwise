import Link from "next/link";
import { BRAND } from "@/content/brand";
import { Logo } from "../Logo";
import { ThemeToggle } from "../ThemeToggle";
import { AccountMenu } from "./AccountMenu";

/** Light top bar: brand on phones (the side rail carries it on desktop), theme and profile on the right. */
export function AppHeader({ accountLabel, initials }: { accountLabel: string; initials: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:justify-end">
        <Link href="/" aria-label={`${BRAND.name} home`} className="rounded-button lg:hidden">
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <AccountMenu accountLabel={accountLabel} initials={initials} />
        </div>
      </div>
    </header>
  );
}
