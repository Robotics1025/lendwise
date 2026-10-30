import type { PublishedProduct } from "@lendwise/api-types";
import { StatusChip } from "@lendwise/ui";

import { LOAN_TYPES } from "@/content/loan-types";
import { applyUrl } from "@/content/site";
import { productCopy } from "@/lib/product-copy";

import { Icon } from "../Icon";
import { LoanArt } from "./LoanArt";

/** Soft card colours, one per loan type (AWS-style pastel stack). */
const TINTS = ["#22D172", "#3B82F6", "#F59565", "#8B5CF6", "#E0B400"];
const CHIPS = ["7–30 days", "For business", "1–12 months", "School fees", "Fast help"];


export function LoanTypes({ products }: { products: readonly PublishedProduct[] }) {
  const published = new Map(products.map((p) => [p.product_id, p]));
  return (
    <section id="loans" aria-labelledby="loans-title" className="section bg-surface">
      <div className="container-site">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-brand-green-text">Loans</p>
          <h2 id="loans-title" className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
            Our Loan Solutions
          </h2>
          <p className="mt-4 text-lg text-text-muted">
            Loans for the moments that matter. We only list a loan as available once its terms are published.
          </p>
        </div>
        {/* Stacking cards: each card sticks a little lower than the one before, so the next one slides over it. */}
        <ul className="stack-list mx-auto mt-12 max-w-5xl">
          {LOAN_TYPES.map((type, i) => {
            const product = published.get(type.productId);
            const available = product !== undefined;
            const copy = product ? productCopy(product) : null;
            return (
              <li
                key={type.productId}
                className="stack-card"
                style={{ "--i": i, "--accent": TINTS[i % TINTS.length] } as React.CSSProperties}
              >
                <div className="flex flex-col gap-6 p-6 sm:p-10">
                  <div className="flex items-center justify-between gap-4">
                    <span className="icon-tile">
                      <Icon name={type.icon} />
                    </span>
                    <span aria-hidden="true" className="text-sm font-semibold tabular-nums text-text-muted">
                      {String(i + 1).padStart(2, "0")} / {String(LOAN_TYPES.length).padStart(2, "0")}
                    </span>
                  </div>
                  <div>
                    <h3 className="text-2xl font-bold tracking-tight sm:text-3xl">{type.title}</h3>
                    <p className="mt-2 text-lg text-text-muted">{type.blurb}</p>
                  </div>
                  {copy ? (
                    <dl className="grid max-w-sm gap-2" data-testid={`loan-terms-${type.productId}`}>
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
                    <p className="text-text-muted">Terms will be published here before this loan opens.</p>
                  )}
                  <div className="mt-auto flex flex-wrap items-center gap-4">
                    <StatusChip
                      tone={available ? "success" : "neutral"}
                      label={available ? "Available now" : "Coming soon"}
                      className="whitespace-nowrap"
                    />
                    {available ? (
                      <a href={applyUrl()} className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-full bg-brand-mint px-5 font-semibold text-brand-navy">
                        Apply now
                        <Icon name="arrow-right" size={18} />
                      </a>
                    ) : null}
                  </div>
                </div>
                <LoanArt icon={type.icon} label={CHIPS[i % CHIPS.length]} />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
