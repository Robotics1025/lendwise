import type { PublishedProduct } from "@lendwise/api-types";

import { FEATURED_LOAN_TYPES, LOAN_TYPES } from "@/content/loan-types";
import { getAppUrl } from "@/content/site";

/**
 * Service-card icons exported from the design (13:66, 14:81, 14:89) at their frame sizes.
 * The design has no quick-loan icon; the hand-with-money-bag icon is the closest match.
 */
const ICONS: Record<string, { src: string; width: number; height: number }> = {
  "personal-loan": { src: "/images/figma/service-personal.svg", width: 78.17, height: 95.17 },
  "business-loan": { src: "/images/figma/service-business.svg", width: 67.83, height: 88.96 },
  "quick-loan": { src: "/images/figma/service-business.svg", width: 67.83, height: 88.96 },
};

/** "Our Services" (38:23): three loan cards and "View more". A card offers Apply only when published. */
export function Services({ products }: { products: readonly PublishedProduct[] }) {
  const published = new Set(products.map((p) => p.product_id));
  const cards = FEATURED_LOAN_TYPES.map((id) => LOAN_TYPES.find((t) => t.productId === id)!);
  const apply = getAppUrl();
  return (
    <section id="loans" aria-labelledby="loans-title" className="fw-services">
      <div className="mx-auto max-w-[1440px] px-4 pt-9 pb-[30px] sm:px-6 xl:px-12 min-[90rem]:px-0">
        <h2
          id="loans-title"
          className="font-raleway text-center text-[32px] leading-[44px] font-bold tracking-[0.5px] text-[var(--fw-ink)] xl:text-[40px] xl:leading-[55.8px]"
        >
          Our Services
        </h2>
        <ul className="mx-auto mt-8 grid max-w-[1243px] gap-6 lg:grid-cols-3 xl:mt-[48px] xl:gap-[33px] min-[90rem]:ml-[81px]">
          {cards.map((type) => {
            const available = published.has(type.productId);
            const icon = ICONS[type.productId];
            return (
              <li
                key={type.productId}
                data-testid={`service-${type.productId}`}
                className="fw-service-card flex flex-col items-center gap-[17px] rounded-[38px] px-4 py-7 text-center xl:min-h-[348px] xl:gap-[21px]"
              >
                <img src={icon.src} alt="" width={icon.width} height={icon.height} className="shrink-0" />
                <h3 className="font-raleway text-[24px] leading-[1.15] font-medium tracking-[0.5px] text-[var(--fw-ink-2)] sm:text-[26px] xl:text-[33px] xl:leading-[34px]">
                  {type.name}
                </h3>
                <p className="font-poppins max-w-[365px] text-[15px] leading-[24px] tracking-[0.5px] text-[var(--fw-card-text)] sm:text-[16px] sm:leading-[26px] xl:text-[18px] xl:leading-[30px]">
                  {type.summary}
                </p>
                {available ? (
                  <a
                    href={apply}
                    aria-label={`Apply now for a ${type.name.toLowerCase()}`}
                    className="fw-cta font-inter mt-auto inline-flex h-10 w-[123px] items-center justify-center rounded-[8px] text-[14px] font-semibold"
                  >
                    Apply now
                  </a>
                ) : (
                  <span className="font-inter mt-auto inline-flex h-10 min-w-[123px] items-center justify-center rounded-[8px] border border-dashed border-[var(--fw-cta-border)] px-3 text-[14px] font-semibold text-[var(--fw-card-text)]">
                    Coming soon
                  </span>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-8 flex justify-center xl:mt-[44px]">
          <a
            href={apply}
            className="font-dm font-dm-opsz inline-flex h-[49px] w-[201px] items-center justify-center rounded-[50px] bg-[var(--fw-view-more-bg)] text-[18px] leading-6 font-medium tracking-[0.5px] text-[var(--fw-view-more-text)]"
          >
            View more
          </a>
        </div>
      </div>
    </section>
  );
}
