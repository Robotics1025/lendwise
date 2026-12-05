import type { InputHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/** Figma form field: 14 px label over a 48 px rounded input. */
export function Field({ label, id, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; id: string }) {
  return (
    <label htmlFor={id} className={cn("grid min-w-0 gap-2", className)}>
      <span className="text-sm font-medium text-ink">{label}</span>
      <input
        id={id}
        className="h-12 w-full min-w-0 rounded-xl border border-line bg-surface px-4 text-base text-ink placeholder:text-ink-2 focus:border-brand focus:outline-none disabled:bg-canvas"
        {...props}
      />
    </label>
  );
}
