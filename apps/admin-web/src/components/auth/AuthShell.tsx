import type { ReactNode } from "react";

const FEATURES: { icon: string; title: string; text: string }[] = [
  { icon: "/icons/document-text.svg", title: "Decide applications", text: "Review, approve or reject with the reasons on record." },
  { icon: "/icons/money-send.svg", title: "Pay out and collect", text: "Release payouts and follow every weekly repayment." },
  { icon: "/icons/security-user.svg", title: "Know your customers", text: "Identity checks, borrowing levels and support in one place." },
];

/** Event chips floating over the brand panel: what the console does, not live data. */
const CHIPS: { icon: string; label: string; className: string }[] = [
  { icon: "/icons/tick-circle.svg", label: "Application approved", className: "self-start xl:left-[4%] xl:top-[4%] [animation-delay:0s]" },
  { icon: "/icons/money-send.svg", label: "Payout sent", className: "self-end xl:right-[4%] xl:top-[36%] [animation-delay:1.2s]" },
  { icon: "/icons/money-recive.svg", label: "Repayment received", className: "self-center xl:left-[12%] xl:bottom-[4%] [animation-delay:2.4s]" },
];

function MaskIcon({ src, className }: { src: string; className?: string }) {
  return <span aria-hidden="true" className={className} style={{ mask: `url(${src}) center / contain no-repeat`, WebkitMask: `url(${src}) center / contain no-repeat`, background: "currentColor" }} />;
}

/** Sign-in pages: a brand panel on wide screens beside one focused form. */
export function AuthShell({ title, description, footer, children }: { title: string; description?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-canvas lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <aside className="relative hidden overflow-hidden bg-brand p-12 text-white lg:m-4 lg:flex lg:flex-col lg:rounded-[40px] xl:p-16">
        <span aria-hidden="true" className="absolute -right-32 -top-32 size-[420px] rounded-full bg-white/10 blur-2xl" />
        <span aria-hidden="true" className="absolute -bottom-40 -left-24 size-[460px] rounded-full bg-[#2d2a8f]/60 blur-3xl" />
        <span
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: "linear-gradient(white 1px, transparent 1px), linear-gradient(90deg, white 1px, transparent 1px)", backgroundSize: "48px 48px" }}
        />

        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.svg" alt="" width={22} height={23} className="brightness-0 invert" />
          </span>
          <span className="text-xl font-bold">LendWise</span>
          <span className="ml-2 rounded-full bg-white/15 px-3 py-1 text-[11px] font-medium uppercase tracking-wider">Staff console</span>
        </div>

        <div className="relative mt-auto max-w-[520px]">
          <h2 className="text-[34px] font-extrabold leading-[1.08] tracking-tight xl:text-[44px] 2xl:text-[52px]">
            Your whole loan book, <span className="whitespace-nowrap text-[#c9c6ff]">under control.</span>
          </h2>
          <p className="mt-5 max-w-[440px] text-base text-white/75">Every application, payout and repayment, with the people behind them, in one calm place.</p>
        </div>

        <div className="relative my-8 flex max-w-[520px] flex-col gap-3 xl:my-10 xl:block xl:h-[170px]">
          {CHIPS.map((c) => (
            <div key={c.label} className={`lw-float flex w-fit items-center gap-3 rounded-2xl bg-white/90 py-3 pl-3 pr-5 text-ink shadow-[0_16px_40px_rgba(20,18,80,0.35)] xl:absolute ${c.className}`}>
              <span className="flex size-9 items-center justify-center rounded-xl bg-lavender-100 text-brand">
                <MaskIcon src={c.icon} className="size-5" />
              </span>
              <span className="text-sm font-semibold">{c.label}</span>
            </div>
          ))}
        </div>

        <ul className="relative grid max-w-[520px] gap-5">
          {FEATURES.map((f) => (
            <li key={f.title} className="flex items-start gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur">
                <MaskIcon src={f.icon} className="size-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold">{f.title}</span>
                <span className="block text-sm text-white/70">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </aside>

      <div className="flex min-h-dvh flex-col px-6 py-10 sm:px-12">
        <div className="flex items-center gap-3 lg:hidden">
          <span className="flex size-11 items-center justify-center rounded-2xl bg-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-mark.svg" alt="" width={22} height={23} />
          </span>
          <span className="text-xl font-bold text-ink">LendWise</span>
        </div>
        <section className="lw-rise m-auto w-full max-w-[420px] py-10">
          <span className="inline-flex items-center gap-2 rounded-full bg-lavender-100 px-3 py-1 text-xs font-medium text-brand">
            <MaskIcon src="/icons/security-user.svg" className="size-3.5" />
            Secure staff access
          </span>
          <h1 className="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-ink sm:text-[36px]">{title}</h1>
          {description ? <p className="mt-2 text-sm text-ink-2">{description}</p> : null}
          <div className="mt-8">{children}</div>
          {footer ? <div className="mt-8 border-t border-line pt-6 text-xs leading-relaxed text-ink-2">{footer}</div> : null}
        </section>
        <p className="text-center text-xs text-ink-2">© LendWise · For authorised staff only</p>
      </div>
    </main>
  );
}
