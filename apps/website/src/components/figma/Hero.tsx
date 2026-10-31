import { applyUrl } from "@/content/site";

/**
 * Hero from the design: full-bleed background (224:6145), copy block (4:61), bank illustration
 * (26:14) and the dotted globe (221:12279) that turns slowly behind it. At 1440 px every piece sits
 * at its frame position; below 1280 px the copy and illustration stack.
 */
export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" data-testid="hero" className="relative overflow-hidden bg-[var(--fw-hero)]">
      <div className="relative mx-auto flex max-w-[1440px] flex-col gap-10 px-4 pt-[120px] pb-16 sm:px-6 lg:pt-[150px] xl:h-[749px] xl:p-0">
        {/* Globe: 855×815 at (490, -180) inside the hero section frame (4:60, 1440×421 at y 200),
            which clips it, so only the band behind the copy and illustration shows. */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[280px] h-[420px] overflow-hidden sm:top-[240px] xl:top-[200px] xl:h-[421px]">
          <div className="absolute top-[-180px] left-1/2 w-[640px] -translate-x-[30%] xl:left-[490px] xl:w-[855.384px] xl:translate-x-0">
            <img
              src="/images/figma/hero-globe.svg"
              alt=""
              width={855.384}
              height={815.102}
              className="fw-globe block h-auto w-full max-w-none"
              fetchPriority="low"
            />
          </div>
        </div>

        <div className="relative xl:absolute xl:top-[218px] xl:left-[98px] xl:w-[612px]">
          <h1
            id="hero-title"
            className="font-raleway max-w-[612px] text-[40px] leading-[46px] font-bold tracking-[0.5px] text-[var(--fw-ink)] sm:text-[56px] sm:leading-[64px] xl:text-[68px] xl:leading-[76px]"
          >
            Simple, Honest Loans for Your Financial Needs.
          </h1>
          <p className="font-dm font-dm-opsz mt-4 max-w-[592px] text-[18px] leading-[normal] tracking-[0.5px] text-[var(--fw-body)]">
            Apply on your phone and see the total you repay, every fee and each payment before you
            accept. If we can offer you a loan, the money goes to your mobile money line.
          </p>
          <a
            href={applyUrl()}
            className="font-dm font-dm-opsz mt-6 inline-flex h-12 items-center rounded-[50px] border-2 border-[var(--fw-outline)] px-5 text-base leading-6 font-medium tracking-[0.5px] whitespace-nowrap text-[var(--fw-ink)]"
          >
            Get started
          </a>
        </div>

        {/* Bank illustration: 644.5×421 at (697.5, 200). Light and dark exports from the design. */}
        <div className="relative w-full max-w-[644.505px] self-center xl:absolute xl:top-[200px] xl:left-[697.495px] xl:w-[644.505px]">
          <img
            src="/images/figma/hero-bank.svg"
            alt=""
            width={644.505}
            height={420.937}
            fetchPriority="high"
            className="fw-only-light block h-auto w-full"
          />
          <img
            src="/images/figma/hero-bank-dark.svg"
            alt=""
            width={644.505}
            height={420.937}
            loading="lazy"
            className="fw-only-dark h-auto w-full"
          />
        </div>
      </div>
    </section>
  );
}
