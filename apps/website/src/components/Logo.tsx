import { BRAND } from "@/content/brand";

/**
 * Brand wordmark with the official brand mark in a blue tile (the same mark the staff console
 * uses). The image is decorative; the name carries the meaning.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={`font-dm font-dm-opsz inline-flex items-center gap-2 text-[22px] leading-[24px] font-bold tracking-[0.15px] sm:gap-2.5 sm:text-[30px] ${className ?? ""}`}
    >
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-brand-mint sm:size-10">
        {/* eslint-disable-next-line @next/next/no-img-element -- tiny static brand mark */}
        <img src="/logo-mark.svg" alt="" width={20} height={20} className="h-5 w-auto brightness-0 invert" />
      </span>
      {BRAND.name}
    </span>
  );
}
