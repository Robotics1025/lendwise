"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "../Icon";
import { NAV_ITEMS, isActive } from "./nav";

/** Phone navigation (below 1024 px): five labelled tabs fixed to the bottom, clear of the gesture bar. */
export function BottomTabs() {
  const pathname = usePathname() ?? "/";
  return (
    <nav
      aria-label="Main"
      data-testid="bottom-tabs"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="mx-auto grid max-w-lg grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item, pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs font-medium ${
                  active ? "text-brand-green-text" : "text-text-muted hover:text-text"
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-chip ${active ? "bg-mint-wash" : ""}`}
                >
                  <Icon name={item.icon} size={22} />
                </span>
                <span>{item.shortLabel}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
