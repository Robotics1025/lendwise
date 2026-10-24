"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "../Icon";
import { NAV_ITEMS, isActive } from "./nav";

/** Desktop navigation (1024 px and up): the same four destinations as a left rail. */
export function SideRail() {
  const pathname = usePathname() ?? "/";
  return (
    <nav
      aria-label="Main"
      data-testid="side-rail"
      className="hidden w-60 shrink-0 border-r border-line bg-surface lg:block"
    >
      <ul className="sticky top-0 space-y-1 p-4">
        {NAV_ITEMS.map((item) => {
          const active = isActive(item, pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-12 items-center gap-3 rounded-button px-3 font-medium ${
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
  );
}
