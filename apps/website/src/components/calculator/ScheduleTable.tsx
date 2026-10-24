import type { Instalment } from "@zenka/api-types";
import { formatDate, formatUGX } from "@zenka/ui";

/** Full repayment schedule. Native table so screen readers announce headers per cell. */
export function ScheduleTable({ instalments }: { instalments: readonly Instalment[] }) {
  return (
    <div tabIndex={0} role="region" aria-label="Repayment schedule, scrolls sideways on small screens" className="overflow-x-auto">
      <table className="money w-full min-w-[320px] text-left text-sm">
        <caption className="sr-only">Repayment schedule</caption>
        <thead>
          <tr className="text-text-on-dark-muted">
            <th scope="col" className="py-2 pr-2 font-medium">#</th>
            <th scope="col" className="py-2 pr-2 font-medium">Due</th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">Principal</th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">Interest</th>
            <th scope="col" className="py-2 text-right font-medium">Payment</th>
          </tr>
        </thead>
        <tbody>
          {instalments.map((row) => (
            <tr key={row.number} className="border-t border-white/10">
              <td className="py-2 pr-2">{row.number}</td>
              <td className="py-2 pr-2 whitespace-nowrap">{formatDate(row.due_date)}</td>
              <td className="py-2 pr-2 text-right">{formatUGX(row.principal)}</td>
              <td className="py-2 pr-2 text-right">{formatUGX(row.interest)}</td>
              <td className="py-2 text-right font-semibold text-white">{formatUGX(row.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
