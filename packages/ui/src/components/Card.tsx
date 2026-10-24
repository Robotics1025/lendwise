import type { HTMLAttributes } from "react";

import { cx } from "../cx";

export type CardProps = HTMLAttributes<HTMLDivElement>;

export function Card({ className, ...rest }: CardProps) {
  return (
    <div
      className={cx("rounded-card bg-surface p-4 text-text shadow-1 sm:p-6", className)}
      {...rest}
    />
  );
}
