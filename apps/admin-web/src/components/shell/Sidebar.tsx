"use client";

import Link from "next/link";
import { Suspense } from "react";

import { CONSOLE_VERSION } from "@/lib/brand";

import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { NavList } from "./NavList";
import { setSidebarCollapsed, useSidebarCollapsed } from "./sidebar-state";

/** Brand block: leaf mark, wordmark and "Loan management". The icon rail keeps only the mark. */
export function Brand({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <Link href="/" className={`flex h-16 shrink-0 items-center text-white ${collapsed ? "justify-center px-0" : "px-6"}`}>
      <span className={`flex flex-col overflow-hidden whitespace-nowrap ${collapsed ? "w-7" : ""}`}>
        <Logo className="text-white" tag={false} />
        <span className={collapsed ? "sr-only" : "pl-9 text-xs font-medium text-[var(--shell-muted)]"}>Loan management</span>
      </span>
      <span className="sr-only"> console home</span>
    </Link>
  );
}

export function SidebarBody({ onNavigate, testId, collapsed = false }: { onNavigate?: () => void; testId?: string; collapsed?: boolean }) {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-width:thin]">
        {/* useSearchParams in the menu needs a Suspense boundary. */}
        <Suspense fallback={null}>
          <NavList onNavigate={onNavigate} testId={testId} collapsed={collapsed} />
        </Suspense>
      </div>
      {collapsed ? null : <p className="px-6 py-3 text-xs text-[var(--shell-muted)]">LendWise Console v{CONSOLE_VERSION}</p>}
    </>
  );
}

/**
 * Fixed sidebar from 1024 px: 264 px with labels, or an 80 px icon rail (remembered per browser).
 * Its width is `--sidebar-w`, which the content column follows. Below 1024 px the same menu lives
 * in a drawer (MobileNav).
 */
export function Sidebar() {
  const collapsed = useSidebarCollapsed();
  const label = collapsed ? "Expand sidebar" : "Collapse sidebar";
  return (
    <aside
      id="console-sidebar"
      className="on-dark fixed inset-y-0 left-0 z-40 hidden w-[var(--sidebar-w)] flex-col bg-[image:var(--shell-gradient)] text-white shadow-[inset_-1px_0_0_rgb(255_255_255/0.06)] transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:flex"
    >
      <Brand collapsed={collapsed} />
      <SidebarBody testId="sidebar" collapsed={collapsed} />
      <div className={`border-t border-white/10 p-3 ${collapsed ? "flex justify-center" : ""}`}>
        <button
          type="button"
          onClick={() => setSidebarCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-controls="console-sidebar"
          title={label}
          className={`inline-flex min-h-11 items-center gap-3 rounded-[10px] text-sm font-medium text-[var(--shell-muted)] transition-colors hover:bg-white/[0.07] hover:text-white ${collapsed ? "w-11 justify-center" : "w-full px-3"}`}
        >
          <Icon name="chevron-right" size={20} className={`shrink-0 transition-transform duration-300 ${collapsed ? "" : "rotate-180"}`} />
          <span className={collapsed ? "sr-only" : ""}>{label}</span>
        </button>
      </div>
    </aside>
  );
}
