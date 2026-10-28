import type { ReactNode } from "react";

/** Definition list in a responsive grid; labels above values. */
export function Fields({ rows, columns = 2 }: { rows: [string, ReactNode][]; columns?: 2 | 3 }) {
  return (
    <dl className={`grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2 ${columns === 3 ? "xl:grid-cols-3" : ""}`}>
      {rows.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="dl-label">{label}</dt>
          <dd className="mt-0.5 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
