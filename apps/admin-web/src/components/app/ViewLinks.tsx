import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Saved views of one list as text links with an underline on the current one (inside a
 * DataTable's `subheader`). Each view is a URL, so links and the back button keep it.
 */
export function ViewLinks({ label, items }: { label: string; items: { href: string; label: ReactNode; active: boolean; key: string }[] }) {
  return (
    <nav aria-label={label} className="-mx-1 overflow-x-auto px-1">
      <ul className="flex min-w-max gap-5 border-b border-border">
        {items.map((v) => (
          <li key={v.key}>
            <Link
              href={v.href}
              scroll={false}
              aria-current={v.active ? "page" : undefined}
              className={cn(
                "-mb-px inline-flex h-10 items-center gap-1.5 border-b-2 text-sm font-medium transition-colors",
                v.active ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {v.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
