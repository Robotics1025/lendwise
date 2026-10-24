import { BRAND } from "@/content/brand";

/** Brand wordmark with the leaf mark used on the website. The SVG is decorative. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 text-xl font-bold tracking-tight ${className ?? ""}`}>
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 32 32" className="shrink-0">
        <path d="M5 27C5 14 13 5 27 5c0 14-9 22-22 22Z" fill="var(--color-brand-mint)" />
        <path
          d="M9 23c4-5 8-8.5 13-11"
          fill="none"
          stroke="var(--color-brand-navy)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
      {BRAND.name}
    </span>
  );
}
