/* eslint-disable @next/next/no-img-element -- static SVG from the design; no optimisation needed */
import Link from "next/link";

import { BRAND } from "@/content/brand";

/**
 * Left half of the design: the logo top left and the page's content centred at 327px wide.
 * Nothing else: no header bar or theme switch (the theme follows the saved choice or the device).
 */
export function AuthColumn({ labelledBy, children }: { labelledBy?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col px-4 pb-10 pt-5 sm:px-[46px] lg:min-h-0 lg:pt-[19px]">
      <Link
        href={process.env.WEBSITE_URL ?? "/"}
        aria-label={`${BRAND.name} home`}
        className="inline-flex items-center gap-[7px] self-start rounded-button text-[20px] font-semibold text-[var(--af-heading)]"
      >
        {BRAND.name}
        <img src="/auth/brand-mark.svg" alt="" width={34} height={34} className="size-[34px]" />
      </Link>
      <main id="main" tabIndex={-1} className="flex flex-1 items-center justify-center pt-8 outline-none lg:py-12">
        <section aria-labelledby={labelledBy} className="w-full max-w-[327px]">
          {children}
        </section>
      </main>
    </div>
  );
}
