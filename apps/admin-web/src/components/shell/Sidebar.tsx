"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { Icon } from "@/components/ui/Icon";
import { listTickets } from "@/lib/support";
import { cn } from "@/lib/utils";

import { NAV, activeHref } from "./nav";
import { signOut } from "./signOut";

const ITEM = "relative flex h-[72px] w-full items-center gap-4 pl-12 pr-8 text-left text-sm";

/** Figma "Navigation / Sidebar": 280 px brand panel with 48 px right corners. */
export function Sidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname() ?? "/";
  const current = activeHref(pathname);
  const owner = NAV.find((s) => s.links?.some((l) => l.href === current))?.label ?? null;
  const [expanded, setExpanded] = useState<string | null>(owner);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    setExpanded(owner);
  }, [owner]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  useEffect(() => {
    let live = true;
    void listTickets("open", null, 50).then((r) => {
      if (live && r.ok) setUnread(r.data.items.filter((t) => t.staff_unread_count > 0).length);
    });
    return () => {
      live = false;
    };
  }, [pathname]);

  return (
    <>
      <div className={cn("fixed inset-0 z-30 bg-black/30 lg:hidden", open ? "block" : "hidden")} onClick={onClose} aria-hidden="true" />
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-[280px] max-w-[calc(100vw-2rem)] flex-col rounded-r-[48px] bg-brand text-white transition-transform lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-[98px] shrink-0 items-end justify-between pb-[18px] pl-12 pr-5">
          <Link href="/" className="flex items-center gap-4" aria-label="LendWise overview" onClick={onClose}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.svg" alt="" width={31} height={32} />
            <span className="text-xl font-bold">LendWise</span>
          </Link>
          <button
            type="button"
            aria-label="Close the menu"
            onClick={onClose}
            className="inline-flex size-11 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <nav aria-label="Main" className="mt-[34px] min-h-0 flex-1 overflow-y-auto">
          <ul>
            {NAV.map((s) => {
              const isOpen = expanded === s.label;
              const active = s.href ? current === s.href : false;
              const tone = active ? "font-semibold text-white" : "font-medium text-lavender-300 hover:text-white";
              return (
                <li key={s.label}>
                  {s.links ? (
                    <button type="button" aria-expanded={isOpen} className={cn(ITEM, tone, owner === s.label && "text-white")} onClick={() => setExpanded(isOpen ? null : s.label)}>
                      <Icon name={s.icon} />
                      <span className="w-32">{s.label}</span>
                      {s.badge === "support" && unread > 0 ? (
                        <span className="absolute left-[196px] flex size-6 items-center justify-center rounded-full bg-white text-xs font-semibold text-brand">{unread}</span>
                      ) : null}
                      <Icon name="arrow-down" className={cn("absolute left-[232px] size-4 transition-transform", isOpen && "rotate-180")} />
                    </button>
                  ) : (
                    <Link href={s.href!} aria-current={active ? "page" : undefined} className={cn(ITEM, tone)} onClick={onClose}>
                      {active ? <span className="absolute left-0 top-0 h-[72px] w-1 rounded-r-2xl bg-white" /> : null}
                      <Icon name={s.icon} />
                      <span className="w-32">{s.label}</span>
                      {s.badge === "support" && unread > 0 ? (
                        <span className="absolute left-[228px] flex size-6 items-center justify-center rounded-full bg-white text-xs font-semibold text-brand">{unread}</span>
                      ) : null}
                    </Link>
                  )}
                  {s.links && isOpen ? (
                    <ul>
                      {s.links.map((l) => {
                        const on = current === l.href;
                        return (
                          <li key={l.href}>
                            <Link
                              href={l.href}
                              aria-current={on ? "page" : undefined}
                              onClick={onClose}
                              className={cn("relative flex h-9 items-center pl-[88px] pr-6 text-[13px]", on ? "text-white" : "text-lavender-300 hover:text-white")}
                            >
                              {on ? <span className="absolute left-0 top-0 h-9 w-1 rounded-r-2xl bg-white" /> : null}
                              {l.label}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </nav>
        <button type="button" className={cn(ITEM, "mb-12 shrink-0 font-medium text-white")} onClick={() => void signOut()}>
          <Icon name="logout" />
          <span className="w-32">Log out</span>
        </button>
      </aside>
    </>
  );
}
