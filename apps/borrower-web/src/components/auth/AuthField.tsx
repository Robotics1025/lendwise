"use client";

import { forwardRef, useId, useState } from "react";

import { Icon } from "../Icon";

interface AuthFieldProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "id"> {
  label: string;
  error?: string | null;
  hint?: string;
  /** "figma": the sign-in / sign-up design's label and input (needs an `.auth-figma` ancestor). */
  variant?: "default" | "figma";
}

/** Labelled input with its error directly below (WCAG 3.3.1) and a show/hide toggle for passwords. */
export const AuthField = forwardRef<HTMLInputElement, AuthFieldProps>(function AuthField(
  { label, error, hint, type = "text", variant = "default", ...input },
  ref,
) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const isPassword = type === "password";
  const figma = variant === "figma";
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`flex flex-col ${figma ? "gap-3" : "gap-1.5"}`}>
      <label htmlFor={id} className={figma ? "af-label" : "text-sm font-semibold"}>
        {label}
      </label>
      <div className="relative">
        <input
          ref={ref}
          id={id}
          type={isPassword && revealed ? "text" : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={`${figma ? "af-input" : "auth-input"} ${isPassword ? "pr-12" : ""}`}
          {...input}
        />
        {isPassword ? (
          <button
            type="button"
            onClick={() => setRevealed((v) => !v)}
            aria-label={revealed ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
            className={`absolute inset-y-0 right-0 flex w-12 items-center justify-center ${figma ? "text-[var(--af-muted)] hover:text-[var(--af-label)]" : "text-text-muted hover:text-text"}`}
          >
            <Icon name={revealed ? "eye-off" : "eye"} size={figma ? 18 : 20} />
          </button>
        ) : null}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="flex items-center gap-1.5 text-sm text-danger">
          <Icon name="circle-alert" size={16} />
          {error}
        </p>
      ) : null}
    </div>
  );
});
