"use client";

import { useState } from "react";

import { Icon } from "../Icon";
import { Modal } from "../Modal";
import { ThemeSwitcher } from "../ThemeToggle";
import { NAV_ITEM, NavList } from "./NavList";
import { SignOutButton } from "./SignOutButton";

/** Below 1024 px the sidebar becomes a drawer behind a Menu button in the top bar. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-haspopup="dialog"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-white/20 hover:bg-white/10 lg:hidden"
      >
        <Icon name="menu" size={22} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Menu" variant="drawer">
        <NavList onNavigate={() => setOpen(false)} testId="drawer-nav" />
        <div className="space-y-3 p-3">
          <SignOutButton className={`${NAV_ITEM} text-white/80 hover:bg-white/6 hover:text-white`} />
          <ThemeSwitcher />
        </div>
      </Modal>
    </>
  );
}
