import { LEGAL, type LegalField } from "@/content/legal";

const LEGAL_ROWS: { field: LegalField; label: string }[] = [
  { field: "entityName", label: "Legal entity" },
  { field: "companyNumber", label: "Company registration no." },
  { field: "umraLicence", label: "UMRA licence no." },
  { field: "pdpoRegistration", label: "Data protection (PDPO) registration no." },
  { field: "address", label: "Office address" },
  { field: "phone", label: "Phone" },
  { field: "whatsapp", label: "WhatsApp" },
  { field: "email", label: "Email" },
  { field: "ratesAsOf", label: "Rates as of" },
];

const POLICY_LINKS = [
  { href: "#fees", label: "Fee schedule" },
  { href: "#never-do", label: "How we use your data" },
  { href: "#trouble-repaying", label: "If you have trouble repaying" },
  { href: "#complaints", label: "Complaints procedure" },
];

/**
 * Required legal identity and disclosures (UMRA Digital Lending Guidelines 19.1). The design's
 * footer has no place for them, so they sit in a compact bar directly under it.
 */
export function LegalBar() {
  return (
    <section aria-labelledby="legal-title" data-testid="legal-bar" className="on-dark bg-[#0b0f14] pb-24 text-white md:pb-0">
      <div className="mx-auto grid max-w-[1440px] gap-8 px-4 py-10 sm:px-6 md:grid-cols-[2fr_1fr] xl:px-[158px]">
        <div>
          <h2 id="legal-title" className="font-dm mb-4 text-base font-semibold">
            Legal details
          </h2>
          <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {LEGAL_ROWS.map(({ field, label }) => (
              <div key={field} className="flex flex-col gap-0.5">
                <dt className="text-white/70">{label}</dt>
                <dd data-legal={field} className="font-medium">
                  {LEGAL[field]}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <div>
          <h2 className="font-dm mb-4 text-base font-semibold">Before you borrow</h2>
          <ul className="flex flex-col">
            {POLICY_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="footer-link">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-white/70">You get a Key Facts document with every figure before you accept any loan.</p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <p className="mx-auto max-w-[1440px] px-4 py-5 text-sm text-white/70 sm:px-6 xl:px-[158px]">
          Loans subject to an assessment of your ability to repay. Regulated by the Uganda Microfinance Regulatory Authority.
          Available in English.
        </p>
      </div>
    </section>
  );
}
