import Link from "next/link";
import type { ReactNode } from "react";

import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

export const legalLinkClass =
  "font-medium text-[var(--fw-green-text)] underline underline-offset-4 [overflow-wrap:anywhere] hover:opacity-80";

const LEGAL_NAV = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms & Conditions" },
  { href: "/delete-account", label: "Delete Account" },
] as const;

export type LegalPagePath = (typeof LEGAL_NAV)[number]["href"];

export type LegalPageProps = {
  currentPath: LegalPagePath;
  eyebrow: string;
  title: string;
  lead: string;
  lastUpdated: string;
  children: ReactNode;
};

/**
 * Shared layout shell for public legal and Google Play policy pages.
 * Reuses the home page's fonts, light/dark tokens, and floating-navbar top clearance.
 */
export function LegalPage({ currentPath, eyebrow, title, lead, lastUpdated, children }: LegalPageProps) {
  return (
    <div className="bg-[var(--fw-page)] text-[var(--fw-body)]">
      <div className="bg-[var(--fw-hero)]">
        <div className="mx-auto max-w-[920px] px-4 pt-[116px] pb-12 sm:px-6 sm:pt-[132px] lg:pt-[148px] lg:pb-14">
          <Link href="/" className={`font-dm font-dm-opsz inline-flex items-center gap-2 text-sm ${legalLinkClass}`}>
            <span aria-hidden="true">&larr;</span> Back to {BRAND.name}
          </Link>
          <p className="font-dm font-dm-opsz mt-6 text-sm font-medium tracking-[0.08em] text-[var(--fw-green-text)] uppercase">
            {eyebrow}
          </p>
          <h1 className="font-raleway mt-3 text-[34px] leading-[1.15] font-bold tracking-[0.3px] text-[var(--fw-ink)] sm:text-[46px]">
            {title}
          </h1>
          <p className="font-dm font-dm-opsz mt-4 max-w-[68ch] text-lg leading-relaxed text-[var(--fw-body)]">
            {lead}
          </p>
          <p className="font-dm font-dm-opsz mt-4 text-sm text-[var(--fw-body)] opacity-85">
            Operated by <strong className="font-semibold text-[var(--fw-ink)]">{LEGAL.entityName}</strong> &middot;
            Updated {lastUpdated}
          </p>
        </div>
      </div>

      <article className="mx-auto max-w-[920px] px-4 py-12 sm:px-6 lg:py-16">
        <aside
          aria-label="Draft review notice"
          className="mb-10 rounded-2xl border border-[#5954ff]/30 bg-[#eeedff] px-5 py-4 text-sm leading-relaxed text-[#14123b] dark:border-[#a5a2ff]/30 dark:bg-[#15283b] dark:text-[#eaf3f0]"
        >
          <strong className="font-semibold">Pending final legal counsel review:</strong> This public notice summarises{" "}
          {BRAND.name}&apos;s draft policy for transparency before launch. Registration numbers, provider regions, and
          statutory timelines are pending final review and approval by Ugandan legal counsel and management.
        </aside>

        <div className="flex flex-col gap-10">{children}</div>

        <nav
          aria-label="Related legal documents"
          className="mt-14 border-t border-[#e1e0ff] pt-8 dark:border-white/15"
        >
          <p className="font-dm font-dm-opsz text-sm font-medium text-[var(--fw-ink-2)]">Legal &amp; privacy pages</p>
          <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-base">
            {LEGAL_NAV.map((item) => {
              const isCurrent = item.href === currentPath;
              return (
                <li key={item.href}>
                  <a
                    href={item.href}
                    aria-current={isCurrent ? "page" : undefined}
                    className={
                      isCurrent
                        ? "font-semibold text-[var(--fw-ink)] underline decoration-[var(--fw-green)] decoration-2 underline-offset-4"
                        : legalLinkClass
                    }
                  >
                    {item.label}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      </article>
    </div>
  );
}

export function LegalSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2
        id={id}
        className="font-raleway text-[24px] leading-snug font-bold tracking-[0.2px] text-[var(--fw-ink)] sm:text-[28px]"
      >
        {title}
      </h2>
      <div className="flex flex-col gap-3 text-base leading-relaxed text-[var(--fw-body)]">{children}</div>
    </section>
  );
}

export function LegalCallout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-[#e1e0ff] bg-[#f7f7ff] p-5 text-[var(--fw-ink)] dark:border-white/15 dark:bg-[#102235] dark:text-[#eaf3f0]">
      <h3 className="font-raleway text-lg font-bold">{title}</h3>
      <div className="mt-2 flex flex-col gap-2 text-base leading-relaxed text-[var(--fw-body)]">{children}</div>
    </div>
  );
}

export function LegalTable({
  caption,
  headers,
  rows,
}: {
  caption: string;
  headers: readonly string[];
  rows: readonly (readonly ReactNode[])[];
}) {
  return (
    <div tabIndex={0} role="region" aria-label={caption} className="overflow-x-auto rounded-2xl border border-[#e1e0ff] dark:border-white/15">
      <table className="w-full min-w-[540px] border-collapse text-left text-sm leading-relaxed">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-[#f5f4ff] text-[var(--fw-ink)] dark:bg-[#15283b] dark:text-[#eaf3f0]">
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col" className="px-3 py-2.5 font-semibold sm:px-4 sm:py-3">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#e1e0ff] dark:divide-white/10">
          {rows.map((cells, idx) => (
            <tr key={idx} className="align-top">
              {cells.map((cell, cellIdx) =>
                cellIdx === 0 ? (
                  <th key={cellIdx} scope="row" className="px-3 py-2.5 font-semibold text-[var(--fw-ink)] sm:px-4 sm:py-3">
                    {cell}
                  </th>
                ) : (
                  <td key={cellIdx} className="px-3 py-2.5 text-[var(--fw-body)] sm:px-4 sm:py-3">
                    {cell}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
