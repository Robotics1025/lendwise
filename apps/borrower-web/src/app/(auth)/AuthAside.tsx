/* eslint-disable @next/next/no-img-element -- static SVG from the design; no optimisation needed */

/** Right-hand illustration panel from the design; hidden on phones so the form comes first. */
export function AuthAside({ title, body }: { title: string; body: string }) {
  return (
    <aside
      aria-label="About LendWise"
      className="hidden min-h-[640px] flex-col justify-center overflow-hidden rounded-[24px] border border-[var(--af-panel-line)] bg-[var(--af-panel)] px-[58px] pb-[94px] pt-[60px] lg:flex"
    >
      <img
        src="/auth/bank-illustration.svg"
        alt=""
        width={483.507}
        height={315.787}
        className="mx-auto h-auto w-full max-w-[483.507px]"
      />
      <div className="mt-[81px] px-2 text-center">
        <p className="text-[27px] leading-[40px] text-[var(--af-heading)]">{title}</p>
        <p className="mx-auto mt-[17px] max-w-[470px] text-[15px] text-[var(--af-panel-body)]">{body}</p>
      </div>
    </aside>
  );
}
