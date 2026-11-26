"use client";

import { Eye, MessageSquare, Phone } from "lucide-react";

import { dialable } from "./QuickView";

const ICON =
  "inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring";

/**
 * The v5 row actions: eye (opens the side panel), call and SMS. Call and SMS show only when the
 * whole number is visible to this person (Operations); masked numbers can't be dialled.
 */
export function RowActions({ name, phone, onView }: { name: string; phone: string | null | undefined; onView: () => void }) {
  const tel = dialable(phone) ? phone.replace(/\s+/g, "") : null;
  return (
    <span className="inline-flex items-center gap-0.5">
      <button type="button" onClick={onView} className={ICON}>
        <Eye aria-hidden="true" className="size-[18px]" />
        <span className="sr-only">Details for {name}</span>
      </button>
      {tel ? (
        <>
          <a href={`tel:${tel}`} className={ICON}>
            <Phone aria-hidden="true" className="size-4" />
            <span className="sr-only">Call {name}</span>
          </a>
          <a href={`sms:${tel}`} className={ICON}>
            <MessageSquare aria-hidden="true" className="size-4" />
            <span className="sr-only">Send an SMS to {name}</span>
          </a>
        </>
      ) : null}
    </span>
  );
}
