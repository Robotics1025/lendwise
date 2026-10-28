import type { ReactNode } from "react";

import { Icon, type IconName } from "../Icon";

/** One headline number. `null` from the backend means too few decisions to say anything yet. */
export function KpiTile({ label, value, unit, detail, icon, tone = "neutral" }: { label: string; value: string | number | null; unit?: string; detail?: ReactNode; icon: IconName; tone?: "neutral" | "danger" }) {
  return (
    <div className="card flex flex-col gap-2">
      <p className="flex items-center gap-2 text-sm font-semibold text-text-muted">
        <Icon name={icon} size={18} className={tone === "danger" ? "text-danger" : "text-brand-green-text"} />
        {label}
      </p>
      {value === null ? (
        <p className="text-lg font-semibold text-text-muted">Not enough data yet</p>
      ) : (
        <p className="text-3xl font-bold tabular-nums">
          {value}
          {unit ? <span className="ml-1 text-lg font-semibold text-text-muted">{unit}</span> : null}
        </p>
      )}
      {detail ? <p className="text-sm text-text-muted">{detail}</p> : null}
    </div>
  );
}
