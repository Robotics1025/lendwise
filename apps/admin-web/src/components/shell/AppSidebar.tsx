"use client";

import { ChevronDown, LogOut } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Sidebar, SidebarContent, SidebarFooter, SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { BRAND } from "@/lib/brand";
import { isLinkActive, navFor, type NavLink, type NavSection } from "@/lib/nav";
import { cn } from "@/lib/utils";

import { signOut } from "./AccountMenu";
import { useMe } from "./MeContext";
import { badgeFor, useNavCounts } from "./NavCounts";

/** A 72 px menu row (Figma "Navigation / Item"): 48 px in, 24 px icon, 14 px label. */
const ROW = "relative flex h-[72px] w-full items-center gap-4 pl-12 pr-8 text-sm outline-none transition-colors focus-visible:bg-sidebar-accent";

/** The white bar at the left edge of the current section. */
function ActiveBar() {
  return <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 rounded-r-2xl bg-white" />;
}

function useCloseOnNavigate(): () => void {
  const { isMobile, setOpenMobile } = useSidebar();
  return () => {
    if (isMobile) setOpenMobile(false);
  };
}

/** The white count circle beside Support (Figma "Navigation / Unread count"). */
function Count({ text, label }: { text: string; label: string }) {
  return (
    <span className="ml-auto flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-white px-1.5 text-xs font-semibold text-primary tabular-nums">
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">, {label}</span>
    </span>
  );
}

function SingleItem({ section, link }: { section: NavSection; link: NavLink }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams()?.toString() ?? "";
  const counts = useNavCounts();
  const close = useCloseOnNavigate();
  const items = section.single ? (section.items ?? []) : [link];
  const active = items.some((i) => isLinkActive(i.href, pathname, search));
  const badge = link.badge ? badgeFor(link.badge, counts) : null;
  const Icon = section.icon;
  return (
    <li>
      <Link
        href={link.href}
        aria-current={active ? "page" : undefined}
        onClick={close}
        className={cn(ROW, active ? "font-semibold text-white" : "font-medium text-sidebar-foreground hover:text-white")}
      >
        {active ? <ActiveBar /> : null}
        <Icon aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.5} />
        <span className="truncate">{section.label}</span>
        {badge ? <Count text={badge.text} label={badge.label} /> : null}
      </Link>
    </li>
  );
}

function GroupItem({ section, items }: { section: NavSection; items: NavLink[] }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams()?.toString() ?? "";
  const counts = useNavCounts();
  const close = useCloseOnNavigate();
  const within = items.some((i) => isLinkActive(i.href, pathname, search));
  const [open, setOpen] = useState(within);
  useEffect(() => {
    if (within) setOpen(true);
  }, [within]);
  const Icon = section.icon;
  const id = `nav-${section.key}`;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className={cn(ROW, "text-left", within ? "font-semibold text-white" : "font-medium text-sidebar-foreground hover:text-white")}
      >
        <Icon aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.5} />
        <span className="truncate">{section.label}</span>
        <ChevronDown aria-hidden="true" className={cn("ml-auto size-4 shrink-0 transition-transform duration-300", open && "rotate-180")} />
      </button>
      <ul id={id} hidden={!open} className="grid pb-3">
        {items.map((item) => {
          const active = isLinkActive(item.href, pathname, search);
          const badge = item.badge ? badgeFor(item.badge, counts) : null;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={close}
                className={cn(
                  "relative flex h-9 items-center gap-2 pl-[88px] pr-8 text-[13px] outline-none transition-colors focus-visible:bg-sidebar-accent",
                  active ? "font-medium text-white" : "text-sidebar-foreground hover:text-white",
                )}
              >
                {active ? <ActiveBar /> : null}
                <span className="truncate">{item.label}</span>
                {badge ? (
                  <span className="ml-auto rounded-full bg-white/15 px-2 text-[11px] font-semibold leading-5 text-white tabular-nums">
                    <span aria-hidden="true">{badge.text}</span>
                    <span className="sr-only">, {badge.label}</span>
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </li>
  );
}

/**
 * The console menu (Figma "Navigation / Sidebar"): a 280 px purple panel with a 48 px rounded
 * right edge, the LendWise mark, the sections (filtered by role) and Log out at the foot. The
 * current section is white with a white bar at the left edge. On phones it opens as a sheet.
 */
export function AppSidebar() {
  const me = useMe();
  const close = useCloseOnNavigate();
  const sections = navFor(me.roles);
  const [leaving, setLeaving] = useState(false);
  return (
    <Sidebar collapsible="offcanvas" className="border-r-0 [&_[data-slot=sidebar-inner]]:overflow-hidden [&_[data-slot=sidebar-inner]]:rounded-r-[48px] [&_[data-slot=sidebar-inner]]:bg-sidebar">
      <SidebarHeader className="h-[98px] shrink-0 justify-end p-0 pl-12">
        <Link href="/" onClick={close} className="flex items-center gap-4 rounded-md text-white outline-none focus-visible:ring-2 focus-visible:ring-white">
          <Image src="/brand/lendwise-mark-white.svg" alt="" width={31} height={32} unoptimized className="h-8 w-[31px]" />
          <span className="text-xl font-bold">{BRAND.name}</span>
          <span className="sr-only">, go to Overview</span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="mt-[34px] gap-0">
        <nav aria-label="Main">
          <ul>
            {sections.map((section) => {
              if (section.link) return <SingleItem key={section.key} section={section} link={section.link} />;
              const items = section.items ?? [];
              if (section.single) return <SingleItem key={section.key} section={section} link={items[0]} />;
              return <GroupItem key={section.key} section={section} items={items} />;
            })}
          </ul>
        </nav>
      </SidebarContent>
      <SidebarFooter className="p-0 pb-12">
        <button
          type="button"
          disabled={leaving}
          onClick={() => {
            setLeaving(true);
            void signOut();
          }}
          className={cn(ROW, "font-medium text-white hover:bg-sidebar-accent")}
        >
          <LogOut aria-hidden="true" className="size-6 shrink-0" strokeWidth={1.5} />
          <span>{leaving ? "Logging out…" : "Log out"}</span>
        </button>
      </SidebarFooter>
    </Sidebar>
  );
}
