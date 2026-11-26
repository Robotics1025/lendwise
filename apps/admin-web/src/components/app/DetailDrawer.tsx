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
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto bg-background p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-3xl">
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <SheetDescription className="sr-only">Details open over the list. Close to go back to it.</SheetDescription>
        <div className="p-5 pt-12 sm:p-8 sm:pt-12">{open ? children : null}</div>
      </SheetContent>
    </Sheet>
  );
}
