"use client";

import type { ReactNode } from "react";

import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";

/**
 * A record (a customer, a loan) opened over its list as a right-side drawer, like the reference
 * review drawer: the list stays behind it and Escape, the X or a click outside closes it.
 */
export function DetailDrawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto bg-card p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[30rem]">
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">Details open over the list. Close to go back to it.</SheetDescription>
        <div className="flex min-h-full flex-col">{open ? children : null}</div>
      </SheetContent>
    </Sheet>
  );
}
