import type { ReactNode } from "react";

/** Sign-in pages: the brand panel colours of the console, one white card. */
export function AuthShell({ title, description, footer, children }: { title: string; description?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-canvas p-4">
      <div className="w-full max-w-[440px]">
        <div className="mb-8 flex items-center justify-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.svg" alt="" width={24} height={25} />
          </span>
          <span className="text-2xl font-bold text-ink">LendWise</span>
        </div>
        <section className="lw-rise rounded-2xl bg-surface px-6 py-8 sm:px-8">
          <h1 className="text-2xl font-extrabold text-ink">{title}</h1>
          {description ? <p className="mt-2 text-sm text-ink-2">{description}</p> : null}
          <div className="mt-6">{children}</div>
        </section>
        {footer ? <div className="mt-6 text-center text-xs text-ink-2">{footer}</div> : null}
      </div>
    </main>
  );
}
