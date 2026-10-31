/* eslint-disable @next/next/no-img-element -- static SVG from the design; no optimisation needed */
import Link from "next/link";

import { ThemeToggle } from "@/components/ThemeToggle";
import { BRAND } from "@/content/brand";

/** Left column of the design: the logo top left, then the page's content centred at 327px wide. */
export function AuthColumn({ labelledBy, children }: { labelledBy?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col px-4 pb-10 pt-5 sm:px-[46px] lg:min-h-0 lg:pt-[19px]">
      <header className="flex items-center justify-between gap-3">
        <Link
          href={process.env.WEBSITE_URL ?? "/"}
          aria-label={`${BRAND.name} home`}
          className="inline-flex items-center gap-[7px] rounded-button text-[20px] font-semibold text-[var(--af-heading)]"
        >
          {BRAND.name}
          <img src="/auth/brand-mark.svg" alt="" width={34} height={34} className="size-[34px]" />
        </Link>
        <ThemeToggle />
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 items-center justify-center pt-8 outline-none lg:pt-12">
        <section aria-labelledby={labelledBy} className="w-full max-w-[327px]">
          {children}
        </section>
      </main>
      <p className="mx-auto mt-10 max-w-[420px] text-center text-xs text-[var(--af-muted)]">
        {BRAND.name} is regulated by the Uganda Microfinance Regulatory Authority (UMRA). We never ask for your Mobile
        Money PIN.
      </p>
    </div>
  );
}
