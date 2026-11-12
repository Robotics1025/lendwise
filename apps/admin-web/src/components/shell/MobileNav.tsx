"use client";

import { useState } from "react";

import { Icon } from "../Icon";
import { Modal } from "../Modal";
import { SidebarBody } from "./Sidebar";

/** Below 1024 px the sidebar is an off-canvas drawer behind a Menu button in the top bar. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open menu"
        aria-haspopup="dialog"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-text transition-colors hover:bg-surface-raised lg:hidden"
      >
        <Icon name="menu" size={24} />
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Menu" variant="drawer">
        <SidebarBody onNavigate={() => setOpen(false)} testId="drawer-nav" />
      </Modal>
    </>
  );
}
