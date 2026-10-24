import Link from "next/link";
import { BRAND } from "@/content/brand";
import { Logo } from "../Logo";
import { AccountMenu } from "./AccountMenu";

/** Navy app bar: brand on the left, profile behind the avatar on the right. */
export function AppHeader({ accountLabel }: { accountLabel: string }) {
  return (
    <header className="on-dark sticky top-0 z-30 bg-brand-navy text-white">
      <div className="flex h-14 items-center justify-between gap-3 px-4 lg:h-16 lg:px-6">
        <Link href="/" aria-label={`${BRAND.name} home`} className="rounded-button">
          <Logo />
        </Link>
        <AccountMenu accountLabel={accountLabel} />
      </div>
    </header>
  );
}
