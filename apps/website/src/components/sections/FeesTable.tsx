import type { PublishedProduct } from "@lendwise/api-types";
import { formatUGX } from "@lendwise/ui";

import { NEVER_CHARGE, POLICY_CHARGES } from "@/content/fees";
import { productCopy } from "@/lib/product-copy";

import { Icon } from "../Icon";
import { SectionHeading } from "./SectionHeading";

function feeAmount(fee: PublishedProduct["fees"][number]): string {
  return fee.kind === "fixed" ? formatUGX(fee.value) : `${fee.value}% of the amount`;
}

export function FeesTable({ product }: { product: PublishedProduct }) {
  const copy = productCopy(product);
  const rows = [
    {
      name: "Interest",
      amount: copy.rate,
      when:
        product.term_unit === "day"
          ? "Charged for the days you borrow and paid with your one repayment."
          : "Charged each month on what you still owe.",
    },
    ...(product.fees.length > 0
      ? product.fees.map((fee) => ({ name: fee.name, amount: feeAmount(fee), when: "Shown in your quote before you apply." }))
      : [{ name: "Processing or arrangement fee", amount: "UGX 0", when: "We don't charge one." }]),
    ...POLICY_CHARGES,
  ];
  return (
    <section id="fees" aria-labelledby="fees-title" className="section bg-surface">
      <div className="container-site">
        <SectionHeading
          id="fees-title"
          title="Fees, all of them"
          sub="Every charge that can apply to your loan, in plain words. Nothing else is ever added."
        />
        <div data-reveal="" className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <div tabIndex={0} role="region" aria-label="Fees table, scrolls sideways on small screens" className="overflow-x-auto rounded-[14px] border border-[var(--site-line)]">
            <table className="w-full min-w-[520px] text-left">
              <caption className="sr-only">Fees and charges</caption>
              <thead className="bg-surface-raised text-sm text-text-muted">
                <tr>
                  <th scope="col" className="px-5 py-3 font-semibold">Charge</th>
                  <th scope="col" className="px-5 py-3 font-semibold">Amount</th>
                  <th scope="col" className="px-5 py-3 font-semibold">When it applies</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.name} className="border-t border-[var(--site-line)] align-top">
                    <th scope="row" className="px-5 py-4 font-semibold">{row.name}</th>
                    <td className="money px-5 py-4 font-semibold">{row.amount}</td>
                    <td className="px-5 py-4 text-text-muted">{row.when}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="self-start rounded-[14px] bg-brand-navy p-6 text-white">
            <h3 className="text-lg font-bold">We never charge</h3>
            <ul className="mt-4 flex flex-col gap-3">
              {NEVER_CHARGE.map((item) => (
                <li key={item} className="flex items-start gap-3">
                  <Icon name="ban" size={20} className="mt-0.5 shrink-0 text-brand-mint" />
                  <span className="text-text-on-dark-muted">{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
