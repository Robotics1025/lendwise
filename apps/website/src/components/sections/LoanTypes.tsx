import type { PublishedProduct } from "@lendwise/api-types";
import { StatusChip } from "@lendwise/ui";

import { LOAN_TYPES } from "@/content/loan-types";
import { applyUrl } from "@/content/site";

import { Icon } from "../Icon";
import { SectionHeading, reveal } from "./SectionHeading";

export function LoanTypes({ products }: { products: readonly PublishedProduct[] }) {
  const published = new Set(products.map((p) => p.product_id));
  return (
    <section id="loans" aria-labelledby="loans-title" className="section bg-surface">
      <div className="container-site">
        <SectionHeading
          id="loans-title"
          title="Our Loan Solutions"
          sub="Loans for the moments that matter. We only list a loan as available once its terms are published."
        />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {LOAN_TYPES.map((type, i) => {
            const available = published.has(type.productId);
            return (
              <li key={type.productId} {...reveal(i)} className="card-site flex flex-col gap-4 p-5">
                <div className="flex items-start gap-4">
                  <span className="icon-tile">
                    <Icon name={type.icon} />
                  </span>
                  <div>
                    <h3 className="text-lg font-bold">{type.title}</h3>
                    <p className="mt-1 text-sm text-text-muted">{type.blurb}</p>
                  </div>
                </div>
                <div className="mt-auto flex items-center justify-between gap-3">
                  <StatusChip
                    tone={available ? "success" : "neutral"}
                    label={available ? "Available now" : "Coming soon"}
                    className="whitespace-nowrap"
                  />
                  {available ? (
                    <a href={applyUrl()} className="inline-flex min-h-11 items-center whitespace-nowrap text-sm font-semibold text-brand-green-text underline-offset-4 hover:underline">
                      Apply now
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
