import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The top of every page: one h1, an optional sentence saying what the page is for, and the
 * page's actions on the right (they wrap under the title on phones). Keep one primary action.
 */
export function PageHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-3xl font-extrabold text-foreground text-balance lg:text-[36px] lg:leading-[1.2]">{title}</h1>
        {description ? <p className="mt-2 max-w-prose text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
