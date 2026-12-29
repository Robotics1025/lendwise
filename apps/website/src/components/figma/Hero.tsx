import { getAppUrl } from "@/content/site";

/**
 * Hero from the design: full-bleed background (224:6145), copy block (4:61), bank illustration
 * (26:14) and the dotted globe (221:12279) that turns slowly behind it, uncropped. At 1440 px every piece sits
 * at its frame position; at 1280–1439 px they sit in a two-column grid; below 1280 px the copy and illustration stack.
 */
export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" data-testid="hero" className="relative bg-[var(--fw-hero)]">
      <div className="relative mx-auto flex max-w-[1440px] flex-col gap-10 px-4 pt-[120px] pb-16 sm:px-6 lg:pt-[150px] xl:grid xl:grid-cols-[minmax(0,612px)_minmax(0,1fr)] xl:items-center xl:gap-8 xl:px-12 xl:pt-[150px] xl:pb-16 min-[90rem]:block min-[90rem]:h-[749px] min-[90rem]:p-0">
        {/* Globe (221:12279): 855×815 at (490, 20) on the full-bleed hero background (224:6145,
            1440×749 from the top of the page, behind the navbar). Nothing clips it: the wrapper
            fades it out softly before the hero's bottom edge, and the page clips sideways at the
            viewport. The wrapper holds the fade so the fade does not turn with the globe. */}
        <div aria-hidden="true" className="fw-globe-wrap pointer-events-none absolute bottom-[-30px] left-1/2 w-[460px] -translate-x-[40%] sm:bottom-[-60px] sm:w-[640px] sm:-translate-x-[30%] xl:top-[20px] xl:bottom-auto xl:left-[490px] xl:w-[855.384px] xl:translate-x-0">
          <img
            src="/images/figma/hero-globe.svg"
            alt=""
            width={855.384}
            height={815.102}
            className="fw-globe block h-auto w-full max-w-none"
            fetchPriority="low"
          />
        </div>

        <div className="relative min-[90rem]:absolute min-[90rem]:top-[218px] min-[90rem]:left-[98px] min-[90rem]:w-[612px]">
          <h1
            id="hero-title"
            className="font-raleway max-w-[612px] text-[34px] leading-[40px] font-bold tracking-[0.5px] text-[var(--fw-ink)] sm:text-[56px] sm:leading-[64px] xl:text-[68px] xl:leading-[76px]"
          >
            Simple, Honest Loans for Your Financial Needs.
          </h1>
          <p className="font-dm font-dm-opsz mt-4 max-w-[592px] text-[18px] leading-[normal] tracking-[0.5px] text-[var(--fw-body)]">
            Apply on your phone and see the total you repay, every fee and each payment before you
            accept. If we can offer you a loan, the money goes to your mobile money line.
          </p>
          <a
            href={getAppUrl()}
            className="font-dm font-dm-opsz mt-6 inline-flex h-12 items-center rounded-[50px] border-2 border-[var(--fw-outline)] px-5 text-base leading-6 font-medium tracking-[0.5px] whitespace-nowrap text-[var(--fw-ink)]"
          >
            Get the app
          </a>
        </div>

        {/* Bank illustration: 644.5×421 at (697.5, 200). Light and dark exports from the design. */}
        <div className="relative w-full max-w-[644.505px] self-center xl:justify-self-center min-[90rem]:absolute min-[90rem]:top-[200px] min-[90rem]:left-[697.495px] min-[90rem]:w-[644.505px]">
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
