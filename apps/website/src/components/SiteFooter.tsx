import { BRAND } from "@/content/brand";
import { LEGAL, type LegalField } from "@/content/legal";
import { NAV_LINKS, applyUrl, signInUrl } from "@/content/site";

import { Logo } from "./Logo";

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

export function SiteFooter() {
  return (
    <footer className="bg-brand-navy pb-24 text-white md:pb-0">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 pt-14 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="flex max-w-sm flex-col gap-3">
          <Logo />
          <p className="text-text-on-dark-muted">{BRAND.tagline}</p>
        </div>
        <div className="flex flex-col gap-4 md:items-end">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-2 gap-y-1 md:justify-end">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="footer-link">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <p className="flex flex-wrap gap-x-2">
            <a href={applyUrl()} className="footer-link footer-link-mint">
              Apply now
            </a>
            <a href={signInUrl()} className="footer-link footer-link-mint">
              Sign in to your dashboard
            </a>
          </p>
        </div>
      </div>

      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[2fr_1fr]">
        <section aria-labelledby="footer-legal">
          <h2 id="footer-legal" className="mb-4 text-base font-semibold">
            Legal details
          </h2>
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            {LEGAL_ROWS.map(({ field, label }) => (
              <div key={field} className="flex flex-col gap-0.5">
                <dt className="text-sm text-text-on-dark-muted">{label}</dt>
                <dd data-legal={field} className="font-medium">
                  {LEGAL[field]}
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <section aria-labelledby="footer-policies">
          <h2 id="footer-policies" className="mb-4 text-base font-semibold">
            Before you borrow
          </h2>
          <ul className="flex flex-col">
            {POLICY_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="footer-link">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-text-on-dark-muted">
            You get a Key Facts document with every figure before you accept any loan.
          </p>
        </section>
      </div>

      <div className="border-t border-white/10">
        <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-text-on-dark-muted sm:px-6">
          Loans subject to an assessment of your ability to repay. Checking your cost is not an offer of a loan.
          Regulated by the Uganda Microfinance Regulatory Authority. Available in English.
        </p>
      </div>
    </footer>
  );
}
