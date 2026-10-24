import type { ReactNode } from "react";

import { cx } from "../cx";

export type StatusTone = "info" | "success" | "warning" | "danger" | "neutral";

export interface StatusChipProps {
  tone: StatusTone;
  label: string;
  /** Decorative icon (e.g. a Lucide icon); the label always carries the meaning. */
  icon?: ReactNode;
  className?: string;
}

const TONES: Record<StatusTone, string> = {
  info: "border-info text-info",
  success: "border-brand-green-text text-brand-green-text",
  warning: "border-warning text-warning",
  danger: "border-danger text-danger",
  neutral: "border-text-muted text-text-muted",
};

export function StatusChip({ tone, label, icon, className }: StatusChipProps) {
  return (
    <span
      data-tone={tone}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-chip border bg-surface px-3 py-1 text-sm font-medium",
        TONES[tone],
        className,
      )}
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex size-4 shrink-0">
          {icon}
        </span>
      ) : null}
      <span>{label}</span>
    </span>
  );
}
