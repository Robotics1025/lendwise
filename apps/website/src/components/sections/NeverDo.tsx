import { NEVER_DO } from "@/content/never-do";

import { Icon } from "../Icon";
import { SectionHeading, reveal } from "./SectionHeading";

/** Replaces the reference's testimonials: verifiable promises instead of unverifiable quotes. */
export function NeverDo() {
  return (
    <section id="never-do" aria-labelledby="never-do-title" className="section bg-surface">
      <div className="container-site">
        <SectionHeading
          id="never-do-title"
          title="Our promises to you"
          sub="What we will never do with your phone, your data or your family. Hold us to it."
        />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {NEVER_DO.map((item, i) => (
            <li key={item.text} {...reveal(i)} className="card-site relative overflow-hidden p-6">
              <span aria-hidden="true" className="promise-mark" />
              <span className="icon-tile">
                <Icon name={item.icon} />
              </span>
              <h3 className="mt-5 text-lg font-bold">{item.title}</h3>
              <p className="mt-2 text-text-muted">{item.text}</p>
            </li>
          ))}
        </ul>
        <p
          {...reveal(4)}
          className="mt-4 flex flex-col gap-3 rounded-[14px] border border-brand-green-text/25 bg-[var(--site-mint-wash)] p-5 sm:flex-row sm:items-center"
        >
          <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-green-text text-white">
            <Icon name="banknote" size={20} />
          </span>
          <span>
            <strong className="font-semibold">No hidden charges.</strong> Every fee is in the{" "}
            <a href="#fees" className="font-semibold text-brand-green-text underline underline-offset-4">
              fees table
            </a>{" "}
            in shillings, and your full cost is shown before you accept a loan.
          </span>
        </p>
      </div>
    </section>
  );
}
