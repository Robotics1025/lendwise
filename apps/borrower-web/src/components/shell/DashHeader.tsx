"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Icon } from "../Icon";
import { SignOutButton } from "../SignOutButton";
import { ThemeToggle } from "../ThemeToggle";

/**
 * The header inside the content panel (Figma "Account header"): the page greeting, the theme
 * switch, notifications and the profile menu. Desktop only; phones keep the compact top bar.
 */
export function DashHeader({ greeting, name }: { greeting: React.ReactNode; name: string }) {
  return (
    <div className="hidden items-center justify-between gap-4 px-[22px] pt-[24px] pb-[12px] lg:flex">
      <div className="min-w-0">{greeting}</div>
      <div className="flex items-center gap-[20px]">
        <ThemeToggle className="size-[40px] border-0 bg-[var(--d-theme-btn)] text-[var(--d-heading)]" />
        <Notifications />
        <ProfileMenu name={name} />
      </div>
    </div>
  );
}

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) close();
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="dash-notifications"
        onClick={() => setOpen((v) => !v)}
        className="flex size-[40px] cursor-pointer items-center justify-center rounded-full text-[var(--d-heading)] hover:bg-black/5 dark:hover:bg-white/10"
      >
        <Icon name="bell" size={22} />
        <span className="sr-only">Notifications</span>
      </button>
      {open ? (
        <div
          id="dash-notifications"
          className="absolute right-0 z-40 mt-2 w-72 rounded-[10px] border border-[var(--d-card-line)] bg-[var(--d-card)] p-4 text-[13px] text-[var(--d-label)] shadow-3"
        >
          <p className="font-bold">Notifications</p>
          <p className="mt-1 text-[var(--d-act-sub)]">You&apos;re all caught up. Updates about your loans will show here.</p>
        </div>
      ) : null}
    </div>
  );
}

function ProfileMenu({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, () => setOpen(false));
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="dash-profile-menu"
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer items-center gap-[9px] rounded-full pr-1 text-[var(--d-heading)]"
      >
        <span className="flex size-[38px] items-center justify-center rounded-full bg-[#1a2e44] text-white dark:bg-[#20364a]">
          <Icon name="user-round" size={24} />
        </span>
        <span className="text-[14px] font-bold">{name}</span>
        <Icon name="chevron-down" size={14} />
        <span className="sr-only"> account menu</span>
      </button>
      {open ? (
        <div
          id="dash-profile-menu"
          className="absolute right-0 z-40 mt-2 w-60 rounded-[10px] border border-[var(--d-card-line)] bg-[var(--d-card)] p-3 text-[var(--d-label)] shadow-3"
        >
          <Link href="/profile" className="flex min-h-11 items-center gap-2 rounded-[8px] px-2 text-[14px] hover:bg-black/5 dark:hover:bg-white/10">
            <Icon name="user-round" size={18} />
            Your profile
          </Link>
          <SignOutButton
            label="Log out"
            className="flex min-h-11 w-full items-center gap-2 rounded-[8px] px-2 text-[14px] hover:bg-black/5 dark:hover:bg-white/10"
          />
        </div>
      ) : null}
    </div>
  );
}
