import { BRAND } from "@/content/brand";

/**
 * Brand wordmark with the leaf mark. The design's wordmark is plain text (DM Sans Bold
 * 30/24), so the existing mark is kept beside it. The SVG is decorative; the name carries the meaning.
 */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      className={`font-dm font-dm-opsz inline-flex items-center gap-2 text-[22px] leading-[24px] font-bold tracking-[0.15px] sm:gap-2.5 sm:text-[30px] ${className ?? ""}`}
    >
      <svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" className="shrink-0">
        <path d="M5 27C5 14 13 5 27 5c0 14-9 22-22 22Z" fill="var(--color-brand-mint)" />
        <path d="M9 23c4-5 8-8.5 13-11" fill="none" stroke="var(--color-brand-navy)" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      {BRAND.name}
    </span>
  );
}
