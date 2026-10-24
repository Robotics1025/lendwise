import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

/** Regulator statement on every page (UMRA Digital Lending Guidelines 19.1(d)–(e)). */
export function RegulatoryStrip() {
  return (
    <section aria-label="Regulatory information" className="bg-[#04182C] text-text-on-dark-muted">
      <p className="mx-auto max-w-6xl px-4 py-2 text-[13px] leading-snug sm:px-6">
        {BRAND.name} is operated by {LEGAL.entityName}, licensed by the Uganda Microfinance Regulatory Authority
        (UMRA). Licence no. <span className="font-medium text-white">{LEGAL.umraLicence}</span>
      </p>
    </section>
  );
}
