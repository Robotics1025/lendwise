import type { PublishedProduct } from "@lendwise/api-types";
import { StatusChip } from "@lendwise/ui";

import { LOAN_TYPES } from "@/content/loan-types";
import { applyUrl } from "@/content/site";
import { productCopy } from "@/lib/product-copy";

import { Icon } from "../Icon";


export function LoanTypes({ products }: { products: readonly PublishedProduct[] }) {
  const published = new Map(products.map((p) => [p.product_id, p]));
  return (
    <section id="loans" aria-labelledby="loans-title" className="section bg-surface">
      <div className="container-site grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-16">
        {/* Heading stays put on large screens while the cards stack beside it. */}
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-green-text">Loans</p>
          <h2 id="loans-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Our Loan Solutions
          </h2>
          <p className="mt-4 max-w-md text-lg text-text-muted">
            Loans for the moments that matter. We only list a loan as available once its terms are published.
          </p>
          <p className="mt-6 hidden text-sm text-text-muted lg:block">Scroll to see each loan.</p>
        </div>
        {/* Stacking cards: each card sticks a little lower than the one before, so the next one slides over it. */}
        <ul className="stack-list">
          {LOAN_TYPES.map((type, i) => {
            const product = published.get(type.productId);
            const available = product !== undefined;
            const copy = product ? productCopy(product) : null;
            return (
              <li
                key={type.productId}
                className="stack-card card-site flex flex-col gap-5 p-6 sm:p-8"
                style={{ "--i": i } as React.CSSProperties}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <span className="icon-tile">
                      <Icon name={type.icon} />
                    </span>
                    <div>
                      <h3 className="text-xl font-bold">{type.title}</h3>
                      <p className="mt-1 text-text-muted">{type.blurb}</p>
                    </div>
                  </div>
                  <span aria-hidden="true" className="text-sm font-semibold tabular-nums text-text-muted">
                    {String(i + 1).padStart(2, "0")} / {String(LOAN_TYPES.length).padStart(2, "0")}
                  </span>
                </div>
                {copy ? (
                  <dl className="grid gap-2 text-sm sm:text-base" data-testid={`loan-terms-${type.productId}`}>
                    <div className="flex justify-between gap-3">
                      <dt className="text-text-muted">Term</dt>
                      <dd className="font-semibold">{product!.term_unit === "day" ? copy.shortest : copy.terms}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-text-muted">Amount</dt>
                      <dd className="money text-right font-semibold">{copy.range}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-text-muted">Interest</dt>
                      <dd className="text-right font-semibold">{copy.monthlyRate} a month</dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-sm text-text-muted">Terms will be published here before this loan opens.</p>
                )}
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
