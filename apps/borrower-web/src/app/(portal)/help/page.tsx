import type { Metadata } from "next";
import { Icon, type IconName } from "@/components/Icon";
import { BRAND } from "@/content/brand";
import { LEGAL, UMRA } from "@/content/legal";

export const metadata: Metadata = { title: "Help" };

const FAQ: { q: string; a: string }[] = [
  {
    q: "How long does a decision take?",
    a: "We aim to decide within one working day of starting the review. Your application's progress is always shown on Home.",
  },
  {
    q: "What will my loan cost?",
    a: "Before you apply you see an estimate of the total you would repay. If we approve you, your offer shows the exact total, every fee and every payment date. Nothing is final until you accept it.",
  },
  {
    q: "Can I repay early?",
    a: "Yes. You can repay part or all of your loan early at any time. Early repayment is your legal right.",
  },
  {
    q: "What happens if I pay late?",
    a: "Talk to us as early as you can. Late charges are simple interest only, never compounded, and capped. We never shame you or contact your family or friends.",
  },
];

const CONTACTS: { icon: IconName; label: string; value: string }[] = [
  { icon: "phone", label: "Call us", value: LEGAL.phone },
  { icon: "message-circle", label: "WhatsApp", value: LEGAL.whatsapp },
  { icon: "mail", label: "Email", value: LEGAL.email },
];

export default function HelpPage() {
  return (
    <div className="space-y-8">
      <h1 className="page-title">Help</h1>

      <section aria-labelledby="contact-heading" className="card space-y-4">
        <h2 id="contact-heading" className="text-lg font-semibold">
          Talk to us
        </h2>
        <ul className="grid gap-3 sm:grid-cols-3">
          {CONTACTS.map((c) => (
            <li key={c.label} className="flex items-center gap-3 rounded-button bg-surface-raised p-3">
              <Icon name={c.icon} size={22} className="shrink-0 text-brand-green-text" />
              <span>
                <span className="block text-sm text-text-muted">{c.label}</span>
                <span className="block font-medium">{c.value}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="faq-heading" className="space-y-3">
        <h2 id="faq-heading" className="text-lg font-semibold">
          Common questions
        </h2>
        <div className="divide-y divide-line rounded-card border border-line bg-surface">
          {FAQ.map((item) => (
            <details key={item.q} className="group px-4">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 font-medium [&::-webkit-details-marker]:hidden">
                {item.q}
                <Icon name="chevron-down" size={20} className="shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-4 text-text-muted">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="complain-heading" className="card space-y-3">
        <h2 id="complain-heading" className="text-lg font-semibold">
          How to complain
        </h2>
        <p>
          Tell us by phone, WhatsApp or email. We aim to resolve every complaint within 30 days. If you
          are not satisfied, you can escalate to the Uganda Microfinance Regulatory Authority (UMRA):
          call <strong>{UMRA.phone}</strong> (toll free) or email <strong>{UMRA.email}</strong>.
        </p>
        <p className="text-sm text-text-muted">
          {BRAND.name} is regulated by UMRA, licence no. {LEGAL.umraLicence}.
        </p>
      </section>
    </div>
  );
}
