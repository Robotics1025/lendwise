import { cn } from "@/lib/utils";

/**
 * The LendWise leaf mark: a mint leaf with a navy vein. `tone="navy"` swaps the colours for use on
 * mint. Decorative: the brand name always sits next to it as text.
 */
export function BrandMark({ className, tone = "mint" }: { className?: string; tone?: "mint" | "navy" }) {
  const leaf = tone === "mint" ? "var(--color-brand-mint)" : "var(--color-brand-navy)";
  const vein = tone === "mint" ? "var(--color-brand-navy)" : "var(--color-brand-mint)";
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className={cn("size-7 shrink-0", className)}>
      <path d="M5 27C5 14 13 5 27 5c0 14-9 22-22 22Z" fill={leaf} />
      <path d="M9 23c4-5 8-8.5 13-11" fill="none" stroke={vein} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}
