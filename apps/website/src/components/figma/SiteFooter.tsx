import type { ReactNode } from "react";

import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";
import { LOAN_TYPES } from "@/content/loan-types";

const PLACEHOLDER = "[TBC]";
// Widen from the literal "[TBC]" so the real-value branch still type-checks once legal.ts is filled in.
const PHONE: string = LEGAL.phone;
const EMAIL: string = LEGAL.email;

function ContactRow({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  return (
    <li className="flex items-start gap-[18px]">
      <img src={icon} alt="" width={20} height={20} className="mt-0.5 size-5 shrink-0" />
      <span className="sr-only">{label}: </span>
      {children}
    </li>
  );
}

function Heading({ id, children, underline, width }: { id: string; children: string; underline: string; width: number }) {
  return (
    <div className="flex flex-col gap-2">
      <h2 id={id} className="text-[22px] leading-6 font-bold tracking-[0.007em] text-white">
        {children}
      </h2>
      <img src={underline} alt="" width={width} height={1} className="block h-px" />
    </div>
  );
}

export type FigmaSiteFooterProps = {
  /** Where the service names link to. */
  servicesHref?: string;
};

/** Dark footer (Figma 96:189, dark 236:8073). Social icons are left out: no social links exist in content. */
export function FigmaSiteFooter({ servicesHref = "/#loans" }: FigmaSiteFooterProps) {
  const linkClass = "underline-offset-4 hover:underline";
  return (
    <footer className="on-dark relative overflow-hidden rounded-t-[40px] bg-[#1c1a5e] text-white sm:rounded-t-[84px]">
      {/* Faceted dark backdrop drawn in CSS (the design's stock photo is not licensed for use). */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(135deg, rgb(255 255 255 / 0.06) 0 25%, transparent 25% 50%, rgb(255 255 255 / 0.04) 50% 75%, transparent 75%) 0 0 / 220px 220px, linear-gradient(225deg, rgb(255 255 255 / 0.05) 0 30%, transparent 30% 60%, rgb(0 0 0 / 0.25) 60%) 0 0 / 340px 300px, radial-gradient(120% 90% at 20% 0%, #3d39b8, #1c1a5e 70%)",
        }}
      />
      <div className="relative mx-auto flex max-w-[1124px] flex-col gap-12 px-6 py-16 sm:px-10 lg:min-h-[492px] lg:flex-row lg:items-center lg:justify-between lg:px-10 lg:py-20 min-[75rem]:px-0">
        <div className="flex max-w-[355px] flex-col gap-6">
          <p className="text-[30px] leading-6 font-bold tracking-[0.005em]">{BRAND.name}</p>
          <p className="text-lg leading-6 tracking-[0.008em]">
            Our mission is to help individuals and small businesses in Uganda borrow fairly, with every cost
            shown up front and repayments they can manage.
          </p>
        </div>

        <div className="flex flex-col gap-12 sm:flex-row sm:gap-12 lg:gap-16 xl:gap-[126px]">
          <section aria-labelledby="figma-footer-services" className="flex flex-col gap-4">
            <Heading id="figma-footer-services" underline="/figma/bottom/underline-services.svg" width={68}>
              OUR SERVICES
            </Heading>
            <ul className="flex flex-col gap-4 text-lg font-medium tracking-[0.064em]">
              {LOAN_TYPES.map((type) => (
                <li key={type.productId}>
                  <a href={servicesHref} className={linkClass}>
                    {type.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="figma-footer-contact" className="flex flex-col gap-4">
            <Heading id="figma-footer-contact" underline="/figma/bottom/underline-contact.svg" width={55}>
              CONTACT US
            </Heading>
            <ul className="flex flex-col gap-4 text-lg font-medium tracking-[0.064em]">
              <ContactRow icon="/figma/bottom/icon-phone.svg" label="Phone">
                {PHONE === PLACEHOLDER ? (
                  <span data-legal="phone">{PHONE}</span>
                ) : (
                  <a data-legal="phone" href={`tel:${PHONE.replace(/[^\d+]/g, "")}`} className={linkClass}>
                    {PHONE}
                  </a>
                )}
              </ContactRow>
              <ContactRow icon="/figma/bottom/icon-email.svg" label="Email">
                {EMAIL === PLACEHOLDER ? (
                  <span data-legal="email">{EMAIL}</span>
                ) : (
                  <a data-legal="email" href={`mailto:${EMAIL}`} className={`${linkClass} break-all`}>
                    {EMAIL}
                  </a>
                )}
              </ContactRow>
              <ContactRow icon="/figma/bottom/icon-location.svg" label="Office address">
                <address data-legal="address" className="max-w-[16rem] not-italic">
                  {LEGAL.address}
                </address>
              </ContactRow>
            </ul>
          </section>
        </div>
      </div>
      <nav
        aria-label="Legal"
        className="relative border-t border-white/10 px-6 py-4"
      >
        <ul className="mx-auto flex max-w-[1124px] flex-wrap items-center justify-center gap-x-8 gap-y-2 text-sm font-medium text-white">
          <li>
            <a href="/privacy" className={linkClass}>
              Privacy Policy
            </a>
          </li>
          <li>
            <a href="/terms" className={linkClass}>
              Terms &amp; Conditions
            </a>
          </li>
          <li>
            <a href="/delete-account" className={linkClass}>
              Delete Account
            </a>
          </li>
        </ul>
      </nav>
      {/* Legal minimum (UMRA GL 19.1): one line in the footer's bottom bar. */}
      <p data-testid="footer-legal" className="relative border-t border-white/10 px-6 py-5 text-center text-sm text-text-on-dark-muted">
        &copy; {new Date().getFullYear()} {BRAND.name} · {BRAND.name} is operated by{" "}
        <span data-legal="entityName">{LEGAL.entityName}</span>, licensed by UMRA, licence no.{" "}
        <span data-legal="umraLicence">{LEGAL.umraLicence}</span> · Loans subject to an assessment of your ability to repay.
      </p>
    </footer>
  );
}
