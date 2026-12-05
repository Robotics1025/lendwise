"use client";

import { LogOut, Monitor, Moon, Sun } from "lucide-react";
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
 * The profile in the top bar (Figma "Navigation / Profile"): photo with the online dot, name and
 * role. It opens a menu with the roles, the theme and signing out.
 */
export function AccountMenu() {
  const me = useMe();
  const theme = useThemeChoice();
  const [leaving, setLeaving] = useState(false);
  const name = me.display_name ?? me.email ?? me.id;
  const roles = staffRolesOf(me.roles);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex min-w-0 items-center gap-3 rounded-full text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="sr-only">Your account: </span>
          <span className="relative shrink-0">
            <Avatar aria-hidden="true" className="size-[50px] rounded-full">
              <AvatarFallback className="rounded-full bg-accent text-sm font-semibold text-primary">{initialsOf(me.display_name) || "?"}</AvatarFallback>
            </Avatar>
            <span aria-hidden="true" className="absolute bottom-0 right-0 size-3 rounded-full border-2 border-card bg-status-success" />
          </span>
          <span className="hidden min-w-0 sm:grid">
            <span className="truncate text-base font-medium text-foreground">{name}</span>
            <span className="truncate text-sm text-muted-foreground">{roles.map((r) => ROLE_LABELS[r]).join(", ")}</span>
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-72 rounded-2xl p-2" align="end" sideOffset={10}>
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-semibold text-foreground">{name}</span>
          {me.email && me.email !== name ? <span className="block truncate text-xs text-muted-foreground">{me.email}</span> : null}
          <ul aria-label="Your roles" className="mt-2 flex flex-wrap gap-1">
            {roles.map((r) => (
              <li key={r} className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-primary">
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
  );
}
