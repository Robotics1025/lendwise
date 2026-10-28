import type { ReactNode } from "react";

import { Logo } from "../Logo";
import { ThemeToggle } from "../ThemeToggle";

/**
 * Centred card on the navy backdrop. The header band (chevron bottom edge) carries the welcome
 * line and the page heading; the form sits below it.
 */
export function AuthCard({ heading, children, footer }: { heading: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="auth-backdrop flex min-h-dvh flex-col">
      <div className="flex justify-end p-3">
        <ThemeToggle className="border-white/30 text-white hover:bg-white/10" />
      </div>
      <main id="main" tabIndex={-1} className="flex flex-1 items-start justify-center px-4 pb-12 outline-none sm:items-center">
        <div className="w-full max-w-[440px] overflow-hidden rounded-[8px] bg-surface text-text shadow-3">
          <div className="auth-band bg-brand-mint px-6 pb-12 pt-7 text-center text-brand-navy">
            <div className="mb-3 flex justify-center">
              <Logo tag={false} onMint />
            </div>
            <p className="text-lg font-semibold">Welcome to LendWise</p>
            <h1 className="text-2xl font-bold tracking-tight">{heading}</h1>
          </div>
          <div className="px-6 pb-7 pt-2 sm:px-8">{children}</div>
          {footer ? <div className="border-t border-line px-6 py-4 text-sm sm:px-8">{footer}</div> : null}
        </div>
      </main>
      <p className="px-4 pb-5 text-center text-xs text-white/80">Authorised LendWise staff only. Every sign-in and decision is recorded.</p>
    </div>
  );
}
