import type { CSSProperties } from "react";

import { cn } from "@/lib/utils";

/**
 * Icons from the Figma file's Iconsax Linear set (public/icons). Drawn as a mask so they take the
 * text colour: `className="size-6 text-white"`.
 */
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
  | "verify"
  | "wallet-3"
  | "warning-2";

export function Icon({ name, className, style }: { name: IconName; className?: string; style?: CSSProperties }) {
  const mask = `url(/icons/${name}.svg) center / contain no-repeat`;
  return <span aria-hidden="true" data-icon={name} className={cn("inline-block size-6 shrink-0 bg-current", className)} style={{ mask, WebkitMask: mask, ...style }} />;
}
