import { BRAND } from "@/content/brand";

import { ScrollReveal } from "./ScrollReveal";

interface Art {
  light: string;
  dark: string;
  width: number;
  height: number;
  /** Frame position inside the 546×270 illustration column at ≥1440 px. */
  x: number;
  y: number;
}

interface Step {
  n: string;
  title: string;
  text: string;
  art: Art;
}

/**
 * Steps from the design (30:61, 30:1105, 35:1623, 30:1137). Copy rewritten for a licensed money
 * lender: no bank, no promises, and every cost shown before the borrower accepts.
 */
const STEPS: Step[] = [
  {
    n: "01",
    title: "Application",
    text: `You apply on your phone through the ${BRAND.name} portal. The application asks for your National ID number, your mobile money line, your income and what the loan is for. Checking what a loan costs needs no personal details at all.`,
    art: { light: "/images/figma/step-application", dark: "", width: 315.6, height: 274.4, x: 90.2, y: -10 },
  },
  {
    n: "02",
    title: "Documentation and Verification",
    text: "We check your National ID and confirm that the mobile money line is registered in your name. We may ask for proof of income, such as recent mobile money statements, to confirm the details you gave us.",
    art: { light: "/images/figma/step-documents.svg", dark: "/images/figma/step-documents-dark.svg", width: 270.253, height: 279.507, x: 138, y: -4.33 },
  },
  {
    n: "03",
    title: "Credit Assessment",
    text: "Before lending, we assess your ability to repay, as the law requires. This includes your income, what you already owe and a check with a licensed credit reference bureau. Your credit record is only checked if you choose to apply.",
    art: { light: "/images/figma/step-assessment.svg", dark: "/images/figma/step-assessment-dark.svg", width: 332.888, height: 347.016, x: 106.6, y: -38.56 },
  },
  {
    n: "04",
    title: "Loan Approval",
    text: "If we can offer you a loan, you see the amount, the interest, every fee, each payment and the total you repay before you accept. Nothing is sent until you say yes; the money then goes to your mobile money line.",
    art: { light: "/images/figma/step-approval.svg", dark: "/images/figma/step-approval-dark.svg", width: 348, height: 323, x: 99, y: -30 },
  },
];

function StepArt({ art, n, from }: { art: Art; n: string; from: "left" | "right" }) {
  const style = { "--x": `${art.x}px`, "--y": `${art.y}px`, "--w": `${art.width}px` } as React.CSSProperties;
  const place =
    "mx-auto block h-auto w-full max-w-[var(--w)] min-[90rem]:absolute min-[90rem]:top-[var(--y)] min-[90rem]:left-[var(--x)] min-[90rem]:mx-0 min-[90rem]:w-[var(--w)]";
  return (
    <div
      data-reveal={from}
      className="fw-step-art relative w-full lg:flex lg:min-h-[270px] lg:flex-1 lg:items-center lg:justify-center min-[90rem]:block min-[90rem]:h-[270px]"
      style={style}
    >
      {n === "04" ? (
        // "Subtract" (30:1143): the shadowed card edge above the approval illustration.
        <img
          src="/images/figma/step-approval-subtract.svg"
          alt=""
          width={432.9}
          height={54.96}
          loading="lazy"
          className="fw-only-light pointer-events-none absolute top-[-12.6px] left-[6.8px] hidden w-[432.9px] max-w-none min-[90rem]:block"
        />
      ) : null}
      {art.dark ? (
        <>
          <img src={art.light} alt="" width={art.width} height={art.height} loading="lazy" className={`fw-only-light ${place}`} />
          <img src={art.dark} alt="" width={art.width} height={art.height} loading="lazy" className={`fw-only-dark ${place}`} />
        </>
      ) : (
        <picture>
          <source srcSet={`${art.light}.avif`} type="image/avif" />
          <img src={`${art.light}.webp`} alt="" width={art.width} height={art.height} loading="lazy" className={place} />
        </picture>
      )}
    </div>
  );
}

/** "How it works" (30:1092 below Our Services): heading 28:1024 and four alternating steps. */
export function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-title" className="bg-[var(--fw-steps)] pt-[74px] pb-16 xl:pb-[128px]">
      <div className="mx-auto max-w-[1440px] px-4 text-center sm:px-6">
        <h2 id="how-title" className="font-raleway text-[32px] leading-[normal] font-bold tracking-[0.5px] text-[var(--fw-ink)] xl:text-[40px]">
          How it works
        </h2>
        <p className="font-dm font-dm-opsz mt-[14px] text-[18px] leading-[normal] tracking-[0.5px] text-[var(--fw-body)]">
          This is how you get a loan from {BRAND.name}, step by step.
        </p>
      </div>
      <ol className="mx-auto mt-[74px] flex max-w-[1440px] flex-col gap-16 px-4 sm:px-6 lg:gap-[74px] lg:px-[60px] xl:px-[158px]">
        {STEPS.map((step, i) => {
          const artFirst = i % 2 === 0;
          return (
            <li key={step.n} className={`flex flex-col items-center gap-8 lg:min-h-[270px] lg:flex-row ${artFirst ? "" : "lg:flex-row-reverse"}`}>
              <StepArt art={step.art} n={step.n} from={artFirst ? "left" : "right"} />
              <div className="relative flex w-full flex-col gap-3 tracking-[0.5px] lg:flex-1">
                {/* Decorative step number on its own line above the title, so it never covers the words.
                    Drawn in CSS so it is not read out or contrast-checked as text. */}
                <span
                  aria-hidden="true"
                  data-n={step.n}
                  data-reveal="up"
                  className="fw-step-number font-raleway pointer-events-none block text-[56px] leading-none font-bold tracking-[0.45px] text-[var(--fw-step-number)] lg:text-[72px]"
                />
                <h3
                  data-reveal="up"
                  className="font-raleway text-[28px] leading-[40px] font-bold text-[var(--fw-ink)] lg:text-[33px] lg:leading-[44px]"
                >
                  <span className="sr-only">Step {Number(step.n)}: </span>
                  {step.title}
                </h3>
                <p
                  data-reveal="up"
                  className="font-dm font-dm-opsz mt-3 text-[18px] leading-[normal] text-[var(--fw-body)]"
                >
                  {step.text}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <ScrollReveal />
    </section>
  );
}
