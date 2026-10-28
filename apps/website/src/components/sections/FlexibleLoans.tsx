import type { PublishedProduct } from "@lendwise/api-types";

import { applyUrl } from "@/content/site";
import { productCopy, termSpan } from "@/lib/product-copy";

import { Icon } from "../Icon";

export function FlexibleLoans({ product, products = [product] }: { product: PublishedProduct; products?: readonly PublishedProduct[] }) {
  const copy = productCopy(product);
  const points = [
    "Clear eligibility and loan information",
    `Flexible repayment, from ${termSpan(products)}`,
    "Simple application from your phone",
    "Support when you need it",
  ];
  return (
    <section aria-labelledby="flexible-title" className="bg-surface pb-16 sm:pb-20">
      <div className="container-site">
        <div data-reveal="" className="card-site grid items-center gap-10 overflow-visible p-6 sm:p-10 lg:grid-cols-2">
          <div>
            <h2 id="flexible-title" className="text-[1.75rem] leading-tight font-bold sm:text-4xl">
              Flexible Loans for a Better Future
            </h2>
            <p className="mt-4 max-w-md text-text-muted">
              Get support when you need it. Check what a loan costs, apply from your phone, and follow your application in
              your secure dashboard.
            </p>
            <ul className="mt-6 flex flex-col gap-3">
              {points.map((point) => (
                <li key={point} className="flex items-center gap-3">
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-green-text text-white">
                    <Icon name="check" size={15} />
                  </span>
                  {point}
                </li>
              ))}
            </ul>
            <a href={applyUrl()} className="btn btn-mint mt-8">
              Apply now
              <Icon name="arrow-right" size={20} />
            </a>
          </div>
          <div className="relative">
            <div className="overflow-hidden rounded-[20px]">
              {/* Pexels photo 38505938 (Pexels licence; see docs/design/image-credits.md), pre-optimised. */}
              <picture>
                <source
                  type="image/avif"
                  srcSet="/images/flexible-shopkeeper-560.avif 560w, /images/flexible-shopkeeper-880.avif 880w"
                  sizes="(min-width: 1024px) 440px, 92vw"
                />
                <img
                  src="/images/flexible-shopkeeper-880.webp"
                  srcSet="/images/flexible-shopkeeper-560.webp 560w, /images/flexible-shopkeeper-880.webp 880w"
                  sizes="(min-width: 1024px) 440px, 92vw"
                  alt="A shop owner holding a tablet in his clothing store"
                  width={880}
                  height={600}
                  loading="lazy"
                  decoding="async"
                  className="block h-auto w-full"
                />
              </picture>
            </div>
            <p
              data-testid="max-amount-stat"
              className="absolute -bottom-5 left-4 flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-3 sm:left-auto sm:right-[-12px] sm:top-[38%] sm:bottom-auto"
            >
              <span className="icon-tile size-11">
                <Icon name="chart-column" size={22} />
              </span>
              <span>
                <span className="money block text-lg font-bold">{copy.maxAmount}</span>
                <span className="text-sm text-text-muted">Maximum loan amount</span>
              </span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
