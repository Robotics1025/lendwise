"use client";

import { ChevronsUpDown, LogOut, Monitor, Moon, Sun } from "lucide-react";
import { useState } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import { navigateHard } from "@/lib/navigate";
import { ROLE_LABELS, staffRolesOf } from "@/lib/roles";
import { setThemeChoice, useThemeChoice, type ThemeChoice } from "@/lib/use-theme";

import { useMe } from "./MeContext";

export function initialsOf(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Ends the session on the server, then reloads into sign-in whatever the answer was. */
export async function signOut(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  } finally {
    navigateHard("/signin");
  }
}

const THEMES: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "Same as device", icon: Monitor },
];

/**
 * The sidebar footer: who is signed in, with a menu for their roles, the theme and signing out.
 * On the icon rail only the avatar shows; the menu opens to the right.
 */
export function AccountMenu() {
  const me = useMe();
  const { isMobile } = useSidebar();
  const theme = useThemeChoice();
  const [leaving, setLeaving] = useState(false);
  const name = me.display_name ?? me.email ?? me.id;
  const roles = staffRolesOf(me.roles);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
              <span className="sr-only">Your account: </span>
              <Avatar aria-hidden="true" className="size-9 rounded-full">
                <AvatarFallback className="rounded-full bg-brand-deep text-xs font-bold text-brand-deep-foreground">{initialsOf(me.display_name) || "?"}</AvatarFallback>
              </Avatar>
              <span className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold text-foreground">{name}</span>
                <span className="truncate text-xs text-muted-foreground">{roles.map((r) => ROLE_LABELS[r]).join(", ")}</span>
              </span>
              <ChevronsUpDown aria-hidden="true" className="ml-auto size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-60 rounded-lg" side={isMobile ? "top" : "right"} align="end" sideOffset={6}>
            <DropdownMenuLabel className="font-normal">
              <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
              {me.email && me.email !== name ? <span className="block truncate text-xs text-muted-foreground">{me.email}</span> : null}
              <ul aria-label="Your roles" className="mt-2 flex flex-wrap gap-1">
                {roles.map((r) => (
                  <li key={r} className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
                    {ROLE_LABELS[r]}
                  </li>
                ))}
              </ul>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setThemeChoice(v as ThemeChoice)} aria-label="Theme">
                {THEMES.map(({ value, label, icon: Icon }) => (
                  <DropdownMenuRadioItem key={value} value={value} onSelect={(e) => e.preventDefault()}>
                    <Icon aria-hidden="true" />
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={leaving}
              onSelect={() => {
                setLeaving(true);
                void signOut();
              }}
            >
              <LogOut aria-hidden="true" />
              {leaving ? "Signing out…" : "Sign out"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
