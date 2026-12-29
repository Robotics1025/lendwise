"use client";

import { useId, useState } from "react";

import { FAQ } from "@/content/faq";

export type FaqItem = { q: string; a: string };

const ALL_ITEMS: FaqItem[] = FAQ.flatMap((group) => group.items);

/** The five questions shown in the Figma design, matched to the closest real answers in content/faq.ts. */
const FEATURED_QUESTIONS = [
  "Who can apply?",
  "Does applying mean I will get a loan?",
  "How much will my loan cost?",
  "Can I repay early?",
  "What happens if I pay late?",
];

export const FEATURED_FAQ_ITEMS: FaqItem[] = FEATURED_QUESTIONS.map((q) => {
  const item = ALL_ITEMS.find((i) => i.q === q);
  if (!item) throw new Error(`FAQ question missing from content/faq.ts: ${q}`);
  return item;
});

export const ALL_FAQ_ITEMS: FaqItem[] = ALL_ITEMS;

export type FaqSectionProps = {
  /** Questions to show. Defaults to the five featured questions; pass ALL_FAQ_ITEMS for every one. */
  items?: FaqItem[];
  /** Section id used for in-page links. */
  id?: string;
  /** Where the "contact us" help text links to. Set to null to hide the help text. */
  contactHref?: string | null;
};

/**
 * FAQ accordion (Figma 207:9, open states 210:15 ff., dark 236:7566).
 * Each question is a real button with aria-expanded; several answers can be open at once.
 */
export function FaqSection({ items = FEATURED_FAQ_ITEMS, id = "faq", contactHref = "#contact" }: FaqSectionProps) {
  const baseId = useId();
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());

  function toggle(index: number) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  return (
    <section
      id={id}
      aria-labelledby={`${baseId}-title`}
      className="bg-[#f5f4ff] px-4 py-12 sm:px-8 sm:py-[58px] dark:bg-[#101f31]"
    >
      <div className="mx-auto flex max-w-[1000px] flex-col items-center gap-[22px]">
        <h2
          id={`${baseId}-title`}
          className="text-center text-[28px] leading-tight font-bold text-brand-navy-2 sm:text-[35px] dark:text-[#eaf3f0]"
        >
          Frequently asked questions
        </h2>
        <p className="text-center text-base text-[#61756e] dark:text-[#eaf3f0]">
          Answers to common questions about borrowing and repayments
        </p>

        <ul className="flex w-full flex-col gap-[22px]">
          {items.map((item, index) => {
            const isOpen = open.has(index);
            const buttonId = `${baseId}-q${index}`;
            const panelId = `${baseId}-a${index}`;
            return (
              <li
                key={item.q}
                className="w-full overflow-hidden rounded-2xl border border-[#e1e0ff] bg-surface shadow-[0_5px_18px_0_rgba(13,36,31,0.06)] dark:border-[#315066] dark:bg-[#1b3146]"
              >
                <h3 className="m-0">
                  <button
                    type="button"
                    id={buttonId}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => toggle(index)}
                    className="flex min-h-12 w-full cursor-pointer items-start justify-between gap-4 px-5 py-[19px] text-left text-base font-bold text-brand-navy-2 sm:px-[26px] sm:text-lg dark:text-[#eaf3f0]"
                  >
                    <span>{item.q}</span>
                    <span
                      aria-hidden="true"
                      className="w-5 shrink-0 text-center text-2xl leading-none text-[#4a45e6] dark:text-brand-mint"
                    >
                      {isOpen ? "−" : "+"}
                    </span>
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={buttonId}
                  hidden={!isOpen}
                  className="-mt-[9px] px-5 pb-[19px] text-sm text-[#52645c] sm:px-[26px] sm:pr-[74px] dark:text-[#c9d6d1]"
                >
                  <p>{item.a}</p>
                </div>
              </li>
            );
          })}
        </ul>

        {contactHref !== null && <FaqHelpText href={contactHref} />}
      </div>
    </section>
  );
}

/** Help text (Figma 44:94), with the design's "please fool free" typo corrected. */
export function FaqHelpText({ href = "#contact" }: { href?: string }) {
  return (
    <p className="mx-auto max-w-[432px] pt-2 text-center text-base leading-[1.77] tracking-[0.025em] text-[#52645c] sm:text-lg dark:text-[#eaf3f0]">
      In case you haven&rsquo;t found the answer to your question, please feel free to{" "}
      <a
        href={href}
        className="font-semibold text-brand-green-text underline underline-offset-4 hover:no-underline"
      >
        contact us
      </a>
      , support will be happy to help you.
    </p>
  );
}
