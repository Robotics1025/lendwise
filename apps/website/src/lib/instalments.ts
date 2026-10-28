import type { Instalment } from "@lendwise/api-types";
import { formatUGX } from "@lendwise/ui";

/** "6 × UGX 181,550" or "11 × UGX 194,975, then UGX 194,965". String comparison only. */
export function summariseInstalments(instalments: readonly Instalment[]): string {
  const count = instalments.length;
  if (count === 0) return "No payments";
  const first = instalments[0].amount;
  const last = instalments[count - 1].amount;
  const head = instalments.slice(0, -1);
  if (instalments.every((i) => i.amount === first)) return `${count} × ${formatUGX(first)}`;
  if (head.every((i) => i.amount === first)) return `${count - 1} × ${formatUGX(first)}, then ${formatUGX(last)}`;
  return `${count} payments, see the schedule`;
}
