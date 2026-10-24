import type { PublishedProduct } from "@zenka/api-types";

import { LEGAL } from "@/content/legal";
import { COST_CTA, applyUrl } from "@/content/site";
import { productCopy } from "@/lib/product-copy";

import { Icon } from "../Icon";
import { PhoneJourney } from "./PhoneJourney";

export function Hero({ product }: { product: PublishedProduct }) {
  const copy = productCopy(product);
  const checklist = [
    <>
      Loan up to <strong className="money block font-semibold text-white">{copy.maxAmount}</strong>
    </>,
    "Quick application",
    "Fast processing",
    "Flexible repayment",
    "Secure & reliable",
  ];

  return (
    <section data-testid="hero" aria-labelledby="hero-title" className="hero on-dark relative overflow-hidden text-white">
      <div aria-hidden="true" className="hero-glow" />
      <div className="container-site relative grid items-center gap-12 pb-16 pt-8 sm:pt-12 lg:grid-cols-[1.2fr_1fr] lg:gap-6 lg:pb-24">
        <div>
          <p className="inline-flex items-center rounded-full border border-brand-mint/40 bg-brand-mint/10 px-3.5 py-1.5 text-[13px] font-semibold text-brand-mint">
            Fast • Simple • Secure
          </p>
          <h1
            id="hero-title"
            className="mt-6 text-[2.6rem] leading-[1.04] font-extrabold tracking-[-0.03em] sm:text-6xl lg:text-[3.7rem] xl:text-[4rem]"
          >
            <span className="block">Get the Right Loan </span>
            <span className="block">for a Brighter </span>
            <span className="block text-brand-mint">Tomorrow</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg text-text-on-dark-muted">
            Borrow <span className="money font-semibold text-white">{copy.range}</span> for {copy.terms}, from{" "}
            {copy.rate}. Money goes straight to MTN MoMo or Airtel Money, and every shilling is shown before you
            accept.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href={applyUrl()} className="btn btn-mint px-7">
              Apply now
              <Icon name="arrow-right" size={20} />
            </a>
            <a href="#how-it-works" className="btn btn-outline-light px-6">
              <Icon name="circle-play" size={22} className="text-brand-mint" />
              How it works
            </a>
          </div>
          <p className="mt-5 text-sm text-text-on-dark-muted">
            Not ready to apply?{" "}
            <a href={COST_CTA.href} className="font-semibold text-white underline decoration-brand-mint decoration-2 underline-offset-4">
              {COST_CTA.label}
            </a>{" "}
            first. No personal details needed.
          </p>
        </div>

        <div className="relative mx-auto w-full max-w-[520px] lg:mr-0">
          <div className="relative">
            <div aria-hidden="true" className="hero-blob" />
            <div className="relative ml-auto w-[70%] lg:w-[66%]">
              {/* Background-removed cut-out (transparent AVIF, WebP fallback) so the person sits on the
                  hero's own background. Pre-optimised; no runtime image optimiser needed. */}
              <picture>
                <source
                  type="image/avif"
                  srcSet="/images/hero-person-380.avif 380w, /images/hero-person-560.avif 560w"
                  sizes="(min-width: 1024px) 345px, 70vw"
                />
                {/* eslint-disable-next-line @next/next/no-img-element -- static, pre-sized responsive image */}
                <img
                  src="/images/hero-person-560.webp"
                  srcSet="/images/hero-person-380.webp 380w, /images/hero-person-560.webp 560w"
                  sizes="(min-width: 1024px) 345px, 70vw"
                  alt="A smiling woman in a green suit checking her loan on a mobile phone"
                  width={560}
                  height={1030}
                  fetchPriority="high"
                  decoding="async"
                  className="hero-person block h-auto w-full"
                />
              </picture>
            </div>

            <div className="absolute bottom-[-6%] left-0 w-[46%] max-w-[180px] sm:w-[38%] sm:left-[2%]">
              <PhoneJourney />
            </div>
          </div>

          <ul
            data-testid="hero-checklist"
            className="glass mt-14 flex flex-col gap-3.5 rounded-2xl p-5 text-[15px] xl:absolute xl:right-[-17%] xl:top-[4%] xl:mt-0 xl:w-[230px]"
          >
            {checklist.map((item, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-mint text-brand-navy">
                  <Icon name="check" size={15} />
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <p
            data-testid="regulator-badge"
            className="glass mt-3 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm xl:absolute xl:bottom-[4%] xl:right-[-8%] xl:mt-0"
          >
            <Icon name="shield-check" size={26} className="shrink-0 text-brand-mint" />
            <span>
              <span className="block font-semibold">Licensed by UMRA</span>
              <span className="text-text-on-dark-muted">Licence No. {LEGAL.umraLicence}</span>
            </span>
          </p>
        </div>
      </div>
    </section>
  );
}
