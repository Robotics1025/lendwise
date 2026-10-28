import { BRAND } from "@/lib/brand";

/** Brand wordmark with the leaf mark, plus a "Staff" tag so nobody mistakes the console for the portal. */
export function Logo({ className, tag = true, onMint = false }: { className?: string; tag?: boolean; onMint?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 text-xl font-bold tracking-tight ${className ?? ""}`}>
      <svg aria-hidden="true" width="28" height="28" viewBox="0 0 32 32" className="shrink-0">
        <path d="M5 27C5 14 13 5 27 5c0 14-9 22-22 22Z" fill={onMint ? "var(--color-brand-navy)" : "var(--color-brand-mint)"} />
        <path d="M9 23c4-5 8-8.5 13-11" fill="none" stroke={onMint ? "var(--color-brand-mint)" : "var(--color-brand-navy)"} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      {BRAND.name}
      {tag ? (
        <span className="rounded-chip border border-current px-2 py-0.5 text-[0.7rem] font-semibold uppercase tracking-wider">Staff</span>
      ) : null}
    </span>
  );
}
