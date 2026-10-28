import Link from "next/link";

import { BRAND } from "@/lib/brand";

import { Logo } from "../Logo";
import { ThemeSwitcher } from "../ThemeToggle";
import { NAV_ITEM, NavList } from "./NavList";
import { SignOutButton } from "./SignOutButton";

/** Desktop navigation (1024 px and up): the dark rail of the Mailtrap-style frame. */
export function Sidebar() {
  return (
    <aside className="on-dark hidden w-64 shrink-0 bg-frame text-white lg:block">
      <div className="sticky top-0 flex h-dvh flex-col">
        <Link href="/" aria-label={`${BRAND.name} console home`} className="flex h-16 shrink-0 items-center px-5">
          <Logo className="text-white" />
        </Link>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NavList testId="sidebar" />
        </div>
        <div className="space-y-3 p-3">
          <SignOutButton className={`${NAV_ITEM} text-white/80 hover:bg-white/6 hover:text-white`} />
          <ThemeSwitcher />
        </div>
      </div>
    </aside>
  );
}
