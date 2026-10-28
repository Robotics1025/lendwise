import { formatUGX } from "@lendwise/ui";

import { BRAND } from "@/content/brand";
import { EXAMPLE } from "@/content/pricing";

import { SectionHeading, reveal } from "./SectionHeading";

const STEPS = [
  { title: "Choose your loan", text: "Pick an amount and months in the app. See the total, every fee and every payment." },
  { title: "Apply", text: "Use your NIN and the mobile money number registered in your name." },
  { title: "Review and accept", text: "If we can offer you a loan, read the Key Facts and decide. Nothing is binding until you accept." },
  { title: "Get paid, then repay", text: "Money arrives on MTN MoMo or Airtel Money. Repay by mobile money and get a receipt every time." },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="section bg-surface">
      <div className="container-site">
        <SectionHeading id="how-title" title="How it works" sub="Four steps, including the part most lenders leave out: repaying." />
        <ol className="steps grid gap-8 md:grid-cols-4 md:gap-6">
          {STEPS.map((step, i) => (
            <li key={step.title} {...reveal(i)} className="relative flex gap-4 md:flex-col">
              <span className="step-num money" aria-hidden="true">
                {i + 1}
              </span>
              <div>
                <h3 className="text-lg font-bold">
                  <span className="sr-only">Step {i + 1}: </span>
                  {step.title}
                </h3>
                <p className="mt-1 text-text-muted">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div {...reveal(4)} className="mx-auto mt-10 max-w-sm rounded-2xl bg-surface-raised p-4">
          <p className="text-xs font-semibold text-text-muted">Example receipt SMS</p>
          <p className="mt-2 rounded-2xl rounded-bl-sm bg-surface p-3 text-sm shadow-1">
            <span className="block text-xs font-bold text-brand-green-text">{BRAND.name}</span>
            Payment of <span className="money font-semibold">{formatUGX(EXAMPLE.instalments[0].amount)}</span> received for
            instalment 1 of {EXAMPLE.termMonths}. Thank you.
          </p>
        </div>
      </div>
    </section>
  );
}
