import type { HTMLAttributes } from "react";

import { cx } from "../cx";
import { formatUGX } from "../format";

export interface MoneyTextProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  /** Decimal string from the API, e.g. "1089300" or "500000.00". */
  amount: string;
}

export function MoneyText({ amount, className, ...rest }: MoneyTextProps) {
  return (
    <span className={cx("tabular-nums whitespace-nowrap", className)} {...rest}>
      {formatUGX(amount)}
    </span>
  );
}
