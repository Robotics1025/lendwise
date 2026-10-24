import type { ButtonHTMLAttributes } from "react";

import { cx } from "../cx";

export type ButtonVariant = "primary" | "secondary" | "ghost";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

const BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-button px-5 py-2.5 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none";

const VARIANTS: Record<ButtonVariant, string> = {
  // Navy on mint (8.1:1) per spec §5.
  primary: "bg-brand-mint text-brand-navy hover:bg-brand-mint-hover",
  secondary: "border border-text-muted bg-surface text-text hover:bg-surface-raised",
  ghost: "bg-transparent text-brand-green-text underline-offset-2 hover:underline",
};

export function Button({ variant = "primary", type = "button", className, ...rest }: ButtonProps) {
  return <button type={type} className={cx(BASE, VARIANTS[variant], className)} {...rest} />;
}
