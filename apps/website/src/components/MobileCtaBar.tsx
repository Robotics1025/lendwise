import { COST_CTA } from "@/content/site";

/** Sticky bottom call to action on small screens (research §7). */
export function MobileCtaBar() {
  return (
    <div
      data-testid="mobile-cta-bar"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-brand-navy/95 px-4 py-3 backdrop-blur md:hidden"
    >
      <a href={COST_CTA.href} className="btn btn-mint w-full">
        {COST_CTA.label}
      </a>
    </div>
  );
}
