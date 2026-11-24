"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { BrandMark } from "@/components/app/BrandMark";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { BRAND } from "@/lib/brand";
import { isLinkActive, navFor, type NavLink, type NavSection } from "@/lib/nav";

import { AccountMenu } from "./AccountMenu";
import { useMe } from "./MeContext";
import { badgeFor, useNavCounts, type Badge } from "./NavCounts";

/** The count pill beside a link. Its words ("14 open") are in the link's accessible name. */
function CountPill({ badge, className }: { badge: Badge; className?: string }) {
  return (
    <span className={className}>
      <span aria-hidden="true">{badge.text}</span>
      <span className="sr-only">, {badge.label}</span>
    </span>
  );
}

const PILL = "ml-auto rounded-full bg-primary px-1.5 text-[0.7rem] leading-5 font-semibold text-primary-foreground tabular-nums";

function useCloseOnNavigate(): () => void {
  const { isMobile, setOpenMobile } = useSidebar();
  return () => {
    if (isMobile) setOpenMobile(false);
  };
}

/** A section that is one page: Home, Customers, Chats. */
function SingleItem({ section, link }: { section: NavSection; link: NavLink }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams()?.toString() ?? "";
  const counts = useNavCounts();
  const close = useCloseOnNavigate();
  const active = isLinkActive(link.href, pathname, search);
  const badge = link.badge ? badgeFor(link.badge, counts) : null;
  const Icon = section.icon;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={active} tooltip={section.label}>
        <Link href={link.href} aria-current={active ? "page" : undefined} onClick={close}>
          <Icon />
          <span>{section.label}</span>
          {badge ? <span className="sr-only">, {badge.label}</span> : null}
          {badge ? <span aria-hidden="true" className="absolute right-1 top-1 hidden size-2 rounded-full bg-primary ring-2 ring-sidebar group-data-[collapsible=icon]:block" /> : null}
        </Link>
      </SidebarMenuButton>
      {badge ? (
        <SidebarMenuBadge className={active ? "text-sidebar-primary-foreground" : "rounded-full bg-primary px-1.5 font-semibold text-primary-foreground"} aria-hidden="true">
          {badge.text}
        </SidebarMenuBadge>
      ) : null}
    </SidebarMenuItem>
  );
}

/** A section with pages under it: an accordion when the menu is open, a flyout on the icon rail. */
function GroupItem({ section, items }: { section: NavSection; items: NavLink[] }) {
  const pathname = usePathname() ?? "/";
  const search = useSearchParams()?.toString() ?? "";
  const counts = useNavCounts();
  const close = useCloseOnNavigate();
  const { state, isMobile } = useSidebar();
  const within = items.some((i) => isLinkActive(i.href, pathname, search));
  const [open, setOpen] = useState(within);
  useEffect(() => {
    if (within) setOpen(true);
  }, [within]);
  const Icon = section.icon;
  const pending = items.some((i) => i.badge && badgeFor(i.badge, counts));

  if (state === "collapsed" && !isMobile) {
    return (
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton isActive={within} aria-label={section.label}>
              <Icon />
              <span>{section.label}</span>
              {pending ? <span aria-hidden="true" className="absolute right-1 top-1 size-2 rounded-full bg-primary ring-2 ring-sidebar" /> : null}
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="right" align="start" sideOffset={8} className="min-w-52">
            <DropdownMenuLabel className="text-muted-foreground">{section.label}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {items.map((item) => {
              const badge = item.badge ? badgeFor(item.badge, counts) : null;
              const active = isLinkActive(item.href, pathname, search);
              return (
                <DropdownMenuItem key={item.href} asChild>
                  <Link href={item.href} aria-current={active ? "page" : undefined} className={active ? "font-semibold" : undefined}>
                    {item.label}
                    {badge ? <CountPill badge={badge} className="ml-auto text-xs font-semibold text-muted-foreground tabular-nums" /> : null}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    );
  }

  return (
    <Collapsible asChild open={open} onOpenChange={setOpen} className="group/collapsible">
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton isActive={within}>
            <Icon />
            <span>{section.label}</span>
            <ChevronDown aria-hidden="true" className="ml-auto size-4! transition-transform duration-300 group-data-[state=open]/collapsible:rotate-180" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {items.map((item) => {
              const active = isLinkActive(item.href, pathname, search);
              const badge = item.badge ? badgeFor(item.badge, counts) : null;
              return (
                <SidebarMenuSubItem key={item.href}>
                  <SidebarMenuSubButton asChild isActive={active}>
                    <Link href={item.href} aria-current={active ? "page" : undefined} onClick={close}>
                      <span>{item.label}</span>
                      {badge ? <CountPill badge={badge} className={`${PILL} ${active ? "bg-sidebar-primary-foreground/15 text-sidebar-primary-foreground" : ""}`} /> : null}
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

const GROUPS = [
  { key: "main", label: "Main menu" },
  { key: "others", label: "Others" },
] as const;

/**
 * The console menu: white, collapsible to icons on desktop (remembered in a cookie), a sheet on
 * phones. Brand at the top, the six sections in two labelled blocks (filtered by role), the
 * account menu at the foot. The current page is a filled deep-green pill.
 */
export function AppSidebar() {
  const me = useMe();
  const close = useCloseOnNavigate();
  const sections = navFor(me.roles);
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border px-3 py-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild className="hover:bg-transparent active:bg-transparent">
              <Link href="/" onClick={close}>
                <BrandMark className="size-9" />
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate text-base font-bold tracking-tight text-foreground">{BRAND.name}</span>
                  <span className="truncate text-xs text-muted-foreground">Micro-loans · Staff console</span>
                </span>
                <span className="sr-only">, go to Home</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent className="px-2 pt-2">
        <nav aria-label="Main">
          {GROUPS.map((group) => {
            const inGroup = sections.filter((s) => s.group === group.key);
            if (!inGroup.length) return null;
            return (
              <SidebarGroup key={group.key}>
                <SidebarGroupLabel className="text-[0.7rem] font-semibold uppercase tracking-[0.08em] text-muted-foreground">{group.label}</SidebarGroupLabel>
                <SidebarMenu className="gap-1.5">
                  {inGroup.map((section) =>
                    section.link ? <SingleItem key={section.key} section={section} link={section.link} /> : <GroupItem key={section.key} section={section} items={section.items ?? []} />,
                  )}
                </SidebarMenu>
              </SidebarGroup>
            );
          })}
        </nav>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border p-3">
        <AccountMenu />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
