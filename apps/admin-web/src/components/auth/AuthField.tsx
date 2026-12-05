import { forwardRef, useId, type InputHTMLAttributes } from "react";

import { cn } from "@/lib/utils";

/** A labelled input with its error under it (Figma inputs: 48 px, 8 px corners, #ccc border). */
export const AuthField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string | null; hint?: string }>(function AuthField(
  { label, error, hint, className, ...props },
  ref,
) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn("h-12 rounded-lg border bg-surface px-4 text-sm text-ink outline-none focus:border-brand", error ? "border-red" : "border-line", className)}
        {...props}
      />
      {hint && !error ? <p className="text-xs text-ink-2">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-red">
          {error}
        </p>
      ) : null}
    </div>
  );
});

export function AuthAlert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="flex items-start gap-2 rounded-lg bg-red-bg px-4 py-3 text-sm text-red">
      <span
        aria-hidden="true"
        className="mt-0.5 inline-block size-4 shrink-0"
        style={{ mask: "url(/icons/warning-2.svg) center / contain no-repeat", WebkitMask: "url(/icons/warning-2.svg) center / contain no-repeat", background: "currentColor" }}
      />
      <span>{children}</span>
    </p>
  );
}

export function AuthButton({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" disabled={pending} className="mt-2 h-12 w-full rounded-lg bg-brand text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60">
      {children}
    </button>
  );
}
