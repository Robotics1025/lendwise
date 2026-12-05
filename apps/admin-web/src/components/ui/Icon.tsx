import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

/** The Iconsax Linear icons from the Figma "Iconography" page (public/icons). */
export type IconName =
  | "activity"
  | "add"
  | "arrow-down"
  | "calendar"
  | "card"
  | "chart-2"
  | "clock"
  | "close-circle"
  | "customers"
  | "document-download"
  | "document-text"
  | "edit-2"
  | "empty-wallet"
  | "filter"
  | "logout"
  | "message"
  | "money-recive"
  | "money-send"
  | "money-time"
  | "more"
  | "notification"
  | "overview"
  | "receipt-2"
  | "reports"
  | "search-normal"
  | "security-user"
  | "settings"
  | "tick-circle"
  | "user-add"
  | "call"
  | "send"
  | "bell"
  | "verify"
  | "wallet-3"
  | "warning-2";

/** Painted with currentColor through a mask, so one SVG serves every colour. */
export function Icon({ name, className, style }: { name: IconName; className?: string; style?: CSSProperties }) {
  const mask = `url(/icons/${name}.svg) center / contain no-repeat`;
  return <span aria-hidden="true" data-icon={name} className={cn("inline-block size-6 shrink-0 bg-current", className)} style={{ mask, WebkitMask: mask, ...style }} />;
}
