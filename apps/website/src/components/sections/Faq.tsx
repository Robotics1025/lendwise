import { FAQ } from "@/content/faq";

import { SectionHeading } from "./SectionHeading";

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="section bg-surface">
      <div className="container-site max-w-4xl">
        <SectionHeading id="faq-title" title="Questions and answers" sub="Straight answers about cost, applying, mobile money and your data." />
        <div className="flex flex-col gap-10">
          {FAQ.map((group) => (
            <div key={group.topic}>
              <h3 className="mb-3 text-lg font-bold">{group.topic}</h3>
              <div className="divide-y divide-[var(--site-line)] border-y border-[var(--site-line)]">
                {group.items.map((item) => (
                  <details key={item.q} className="faq group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 font-semibold">
                      {item.q}
                      <span aria-hidden="true" className="faq-toggle" />
                    </summary>
                    <p className="max-w-3xl pb-5 text-text-muted">{item.a}</p>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
