import type { ReactNode } from "react";

import { BrandMark } from "@/components/app/BrandMark";
import { BRAND } from "@/lib/brand";

import { ThemeButton } from "./ThemeButton";

/**
 * Sign-in layout (shadcn login-03 style, split screen): the form on the left, a navy brand panel
 * on the right from 1024 px. On phones the panel's mark and name sit above the form instead.
 */
export function AuthShell({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh bg-card lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-4 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-2.5 font-semibold tracking-tight text-foreground">
            <BrandMark className="size-7" />
            <span className="text-lg">{BRAND.name}</span>
            <span className="rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">Staff</span>
          </span>
          <ThemeButton />
        </div>
        <main id="main" tabIndex={-1} className="flex flex-1 items-center justify-center py-10 outline-none">
          <div className="w-full max-w-sm">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
            {description ? <div className="mt-2 text-sm text-muted-foreground">{description}</div> : null}
            <div className="mt-8">{children}</div>
            {footer ? <div className="mt-8 border-t border-border pt-6 text-sm text-muted-foreground">{footer}</div> : null}
          </div>
        </main>
        <p className="text-xs text-muted-foreground">Authorised {BRAND.name} staff only. Every sign-in and decision is recorded.</p>
      </div>
      <BrandPanel />
    </div>
  );
}

/**
 * The deep-green half: the LendWise mark large, on faint diagonal lines, with one plain line about
 * what the console is for. Decorative except for the line itself.
 */
function BrandPanel() {
  return (
    <aside aria-label={`About the ${BRAND.name} console`} className="relative isolate m-3 hidden overflow-hidden rounded-3xl bg-[linear-gradient(140deg,var(--brand-deep)_0%,var(--brand-deep-2)_55%,#07213c_100%)] text-white lg:flex lg:flex-col lg:justify-between">
      <svg aria-hidden="true" className="absolute inset-0 size-full text-white/[0.05]" preserveAspectRatio="xMidYMid slice" viewBox="0 0 600 800">
        <defs>
          <pattern id="lw-veins" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)">
            <path d="M0 30h60" stroke="currentColor" strokeWidth="1" />
          </pattern>
        </defs>
        <rect width="600" height="800" fill="url(#lw-veins)" />
      </svg>
      <BrandMark tone="green" className="absolute -right-20 -top-16 size-[26rem] opacity-[0.16]" />
      <span className="relative flex items-center gap-2 self-start p-12 pb-0 text-lg font-semibold tracking-tight">
        <BrandMark tone="green" className="size-8" />
        {BRAND.name}
      </span>
      
      <div className="relative max-w-md p-12">
        <p className="text-3xl font-semibold leading-tight tracking-tight">Every loan request, ID check and repayment in one place.</p>
        <p className="mt-4 text-sm text-white/80">The {BRAND.name} staff console.</p>
      </div>
    </aside>
  );
}
