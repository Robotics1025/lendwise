"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND } from "@/content/brand";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { SignOutButton } from "../SignOutButton";
import { ThemeSwitcher } from "../ThemeToggle";
import { NAV_GROUPS, isActive } from "./nav";

const ITEM = "flex min-h-11 w-full items-center gap-3 rounded-button px-3 text-[0.95rem] font-medium transition-colors duration-150";

/** Desktop navigation (1024 px and up): a dark rail in the app frame, as in the Mailtrap reference. */
export function SideRail() {
  const pathname = usePathname() ?? "/";
  return (
    <aside className="on-dark hidden w-64 shrink-0 bg-frame text-white lg:block">
      <div className="sticky top-0 flex h-dvh flex-col">
        <Link href="/" aria-label={`${BRAND.name} home`} className="flex h-16 shrink-0 items-center px-5">
          <Logo className="text-white" />
        </Link>
        <nav aria-label="Main" data-testid="side-rail" className="flex-1 overflow-y-auto px-3 pt-2">
          {NAV_GROUPS.map((group) => (
            <div key={group.title ?? "main"} className="mb-5">
              {group.title ? (
                <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wider text-white/50">{group.title}</p>
              ) : null}
              <ul className="space-y-1">
                {group.items.map((item) => {
                  const active = isActive(item, pathname);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={`${ITEM} ${
                          active
                            ? "bg-white/12 text-white ring-1 ring-white/15"
                            : "text-white/75 hover:bg-white/6 hover:text-white"
                        }`}
                      >
                        <Icon name={item.icon} size={20} className={active ? "text-brand-mint" : ""} />
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="space-y-3 p-3">
          <SignOutButton label="Log out" className={`${ITEM} text-white/75 hover:bg-white/6 hover:text-white`} />
          <ThemeSwitcher />
        </div>
      </div>
    </aside>
  );
}
