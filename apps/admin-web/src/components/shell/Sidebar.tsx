"use client";

import Link from "next/link";
import { Suspense } from "react";

import { CONSOLE_VERSION } from "@/lib/brand";

import { Logo } from "../Logo";
import { NavList } from "./NavList";

/** Brand block: leaf mark, wordmark and "Loan management". */
export function Brand() {
  return (
    <Link href="/" className="flex h-[72px] shrink-0 flex-col justify-center px-5 text-white">
      <Logo className="text-white" tag={false} />
      <span className="pl-9 text-xs font-medium text-[var(--shell-muted)]">Loan management</span>
      <span className="sr-only"> console home</span>
    </Link>
  );
}

export function SidebarBody({ onNavigate, testId }: { onNavigate?: () => void; testId?: string }) {
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {/* useSearchParams in the menu needs a Suspense boundary. */}
        <Suspense fallback={null}>
          <NavList onNavigate={onNavigate} testId={testId} />
        </Suspense>
      </div>
      <p className="px-5 py-4 text-xs text-[var(--shell-muted)]">LendWise Console v{CONSOLE_VERSION}</p>
    </>
  );
}

/** Fixed 250 px sidebar from 1024 px; below that the same menu lives in a drawer (MobileNav). */
export function Sidebar() {
  return (
    <aside className="on-dark fixed inset-y-0 left-0 z-40 hidden w-[250px] flex-col bg-shell text-white lg:flex">
      <Brand />
      <SidebarBody testId="sidebar" />
    </aside>
  );
}
