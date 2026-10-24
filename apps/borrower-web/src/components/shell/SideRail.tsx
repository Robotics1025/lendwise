"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/content/brand";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { SignOutButton } from "../SignOutButton";
import { NAV_ITEMS, isActive } from "./nav";

const ITEM = "flex min-h-12 w-full items-center gap-3 rounded-button px-3 font-medium";

/** Desktop navigation (1024 px and up): brand, the five destinations, and log out at the bottom. */
export function SideRail() {
  const pathname = usePathname() ?? "/";
  return (
    <aside className="hidden w-64 shrink-0 border-r border-line bg-surface lg:block">
      <div className="sticky top-0 flex h-dvh flex-col">
        <Link href="/" aria-label={`${BRAND.name} home`} className="flex h-16 items-center px-6">
          <Logo />
        </Link>
        <nav aria-label="Main" data-testid="side-rail" className="flex-1 px-4 pt-4">
          <ul className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`${ITEM} ${
                      active
                        ? "bg-mint-wash text-brand-green-text"
                        : "text-text-muted hover:bg-surface-raised hover:text-text"
                    }`}
                  >
                    <Icon name={item.icon} size={22} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="border-t border-line p-4">
          <SignOutButton label="Log out" className={`${ITEM} text-text-muted hover:bg-surface-raised hover:text-text`} />
        </div>
      </div>
    </aside>
  );
}
