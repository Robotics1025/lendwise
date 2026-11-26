import type { ReactNode } from "react";

import { BrandMark } from "@/components/app/BrandMark";
import { BRAND } from "@/lib/brand";

import { ThemeButton } from "./ThemeButton";

/**
 * Sign-in layout: one centred white card on the grey canvas. Logo and name on top, a short
 * greeting, the form, then a quiet line under the card. The theme switch sits in the corner.
 */
export function AuthShell({ title, description, children, footer }: { title: string; description?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col items-center bg-background px-4 py-10">
      <div className="absolute top-4 right-4">
        <ThemeButton />
      </div>
      <main id="main" tabIndex={-1} className="flex w-full flex-1 flex-col items-center justify-center outline-none">
        <div className="lw-rise w-full max-w-[30rem] rounded-2xl border border-border bg-card px-6 py-10 shadow-[0_12px_32px_-12px_rgb(33_24_37/0.14)] sm:px-8">
          <div className="flex items-center justify-center gap-3">
            <BrandMark className="size-10" />
            <span className="text-2xl font-bold tracking-tight text-foreground">{BRAND.name}</span>
          </div>
          <div className="mt-7 text-center">
            <h1 className="text-[1.75rem] leading-tight font-bold tracking-tight text-foreground">{title}</h1>
            {description ? <div className="mt-3 text-[0.9375rem] text-muted-foreground">{description}</div> : null}
          </div>
          <div className="mt-8">{children}</div>
          {footer ? <div className="mt-8 border-t border-border pt-6 text-center text-sm text-muted-foreground">{footer}</div> : null}
        </div>
        <p className="mt-10 max-w-[30rem] text-center text-xs text-muted-foreground">
          © {new Date().getFullYear()} {BRAND.name} staff console. Authorised staff only; every sign-in and decision is recorded.
        </p>
      </main>
    </div>
  );
}
