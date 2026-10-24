import type { ApplicationStatus } from "@/lib/api-types";
import { stepsFor, type StepState } from "@/lib/status";
import { Icon, type IconName } from "../Icon";

const MARK: Record<StepState, { icon: IconName; className: string; srText: string }> = {
  done: { icon: "circle-check", className: "text-brand-green-text", srText: "done" },
  current: { icon: "circle", className: "text-info", srText: "current step" },
  upcoming: { icon: "circle", className: "text-text-muted/60", srText: "not yet" },
  soon: { icon: "clock", className: "text-text-muted", srText: "coming soon" },
};

/** Application progress. The current step carries aria-current="step"; state is never colour-only. */
export function StatusStepper({ status }: { status: ApplicationStatus }) {
  const steps = stepsFor(status);
  return (
    <ol aria-label="Application progress" className="space-y-0">
      {steps.map((step, index) => {
        const mark = MARK[step.state];
        const last = index === steps.length - 1;
        return (
          <li
            key={step.key}
            aria-current={step.state === "current" ? "step" : undefined}
            className="relative flex gap-3 pb-4 last:pb-0"
          >
            {!last ? (
              <span
                aria-hidden="true"
                className={`absolute left-[11px] top-7 h-[calc(100%-1.5rem)] w-0.5 ${
                  step.state === "done" ? "bg-brand-green-text" : "bg-line"
                }`}
              />
            ) : null}
            <span className={`relative flex size-6 shrink-0 items-center justify-center ${mark.className}`}>
              <Icon name={mark.icon} size={24} />
              {step.state === "current" ? (
                <span aria-hidden="true" className="absolute size-2.5 rounded-full bg-info" />
              ) : null}
            </span>
            <div className="min-w-0">
              <p className={step.state === "current" ? "font-semibold text-text" : "text-text-muted"}>
                {step.label}
                <span className="sr-only"> ({mark.srText})</span>
              </p>
              {step.detail ? <p className="text-sm text-text-muted">{step.detail}</p> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
