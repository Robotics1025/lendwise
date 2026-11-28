import type { ReactNode } from "react";

import { BrandMark } from "@/components/app/BrandMark";
import { BRAND } from "@/lib/brand";

import { ThemeButton } from "./ThemeButton";

/**
 * Sign-in layout (shadcn login-04): a muted page with one card split in two, the form on the
 * left and the LendWise brand panel on the right from 768 px. Phones get the form only, with the
 * mark and name above the heading.
 */
export function AuthShell({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-muted p-4 sm:p-6 md:p-10">
      <div className="absolute top-4 right-4">
        <ThemeButton />
      </div>
      <main id="main" tabIndex={-1} className="w-full max-w-sm outline-none md:max-w-4xl">
        <div className="flex flex-col gap-6">
          <div className="grid overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-soft md:grid-cols-2">
            <div className="p-6 sm:p-8 md:p-10">
              <div className="flex flex-col items-center gap-2 text-center">
                <span className="mb-2 flex items-center gap-2 font-semibold tracking-tight text-foreground">
                  <BrandMark className="size-7" />
                  <span className="text-lg">{BRAND.name}</span>
                  <span className="rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">Staff</span>
                </span>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
                {description ? <div className="text-sm text-balance text-muted-foreground">{description}</div> : null}
              </div>
              <div className="mt-8">{children}</div>
              {footer ? <div className="mt-8 border-t border-border pt-6 text-center text-sm text-muted-foreground">{footer}</div> : null}
            </div>
            <BrandPanel />
          </div>
          <p className="px-6 text-center text-xs text-balance text-muted-foreground">Authorised {BRAND.name} staff only. Every sign-in and decision is recorded.</p>
        </div>
      </main>
    </div>
  );
}

/**
 * The card's right half (where login-04 has its picture): the LendWise mark large on deep green
 * with faint diagonal lines, and one plain line about what the console is for.
 */
function BrandPanel() {
  return (
    <aside
      aria-label={`About the ${BRAND.name} console`}
      className="relative isolate hidden overflow-hidden bg-[linear-gradient(140deg,var(--brand-deep)_0%,var(--brand-deep-2)_55%,#07213c_100%)] text-white md:flex md:flex-col md:justify-between"
    >
      <svg aria-hidden="true" className="absolute inset-0 size-full text-white/[0.05]" preserveAspectRatio="xMidYMid slice" viewBox="0 0 600 800">
        <defs>
          <pattern id="lw-veins" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
            <path d="M0 30h60" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="600" height="800" fill="url(#lw-veins)" />
      </svg>
      <BrandMark tone="green" className="absolute -top-16 -right-20 size-[22rem] opacity-[0.16]" />
      <span className="relative flex items-center gap-2 self-start p-10 pb-0 text-lg font-semibold tracking-tight">
        <BrandMark tone="green" className="size-8" />
        {BRAND.name}
      </span>
      <div className="relative p-10">
        <p className="text-2xl leading-tight font-semibold tracking-tight">Every loan request, ID check and repayment in one place.</p>
        <p className="mt-3 text-sm text-white/80">The {BRAND.name} staff console.</p>
      </div>
    </aside>
  );
}
