import { Icon } from "../Icon";

/**
 * Decorative illustration for the staff sign-in pages, drawn in the borrower portal's style (soft
 * coral blob, objects floating on it): an application card with a review checklist, a National ID
 * card and a magnifier. Brand palette only; outlines use currentColor so both themes work.
 */
export function AuthIllustration({ note = "Every decision reviewed and recorded" }: { note?: string }) {
  return (
    <figure className="flex flex-col items-center gap-6 text-brand-navy dark:text-text">
      <svg viewBox="0 0 360 320" role="img" aria-label="A loan application with a review checklist, a National ID card and a magnifying glass" className="w-full max-w-[380px]">
        <path d="M64 168c-14-62 30-118 98-128 70-10 140 18 158 82 18 63-18 136-90 152-73 16-152-41-166-106Z" className="fill-[#FCD9C4] dark:fill-[#3a2a22]" />
        <path d="M40 120c-18 18-14 40 6 50" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5 6" strokeLinecap="round" />
        <circle cx="54" cy="106" r="7" fill="none" stroke="currentColor" strokeWidth="2" />

        <g transform="rotate(-6 180 150)">
          <rect x="112" y="52" width="140" height="196" rx="14" className="fill-white dark:fill-[#0B1724]" stroke="currentColor" strokeWidth="3" />
          <rect x="128" y="70" width="70" height="9" rx="4.5" fill="currentColor" />
          <rect x="128" y="86" width="44" height="7" rx="3.5" fill="currentColor" opacity=".45" />
          {[0, 1, 2].map((i) => (
            <g key={i} transform={`translate(0 ${i * 34})`}>
              <rect x="128" y="110" width="20" height="20" rx="5" fill="#22D172" stroke="currentColor" strokeWidth="2.5" />
              <path d="m132.5 120 4 4 7-8" fill="none" stroke="#07213C" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              <rect x="156" y="114" width="78" height="7" rx="3.5" fill="currentColor" opacity=".8" />
              <rect x="156" y="125" width="50" height="5" rx="2.5" fill="currentColor" opacity=".35" />
            </g>
          ))}
          <rect x="128" y="214" width="108" height="22" rx="11" fill="#07213C" />
          <text x="182" y="229" textAnchor="middle" fontSize="10" fontWeight="700" fill="#22D172">
            Ready to decide
          </text>
        </g>

        <g transform="rotate(9 286 98)">
          <rect x="244" y="66" width="92" height="60" rx="8" className="fill-white dark:fill-[#0B1724]" stroke="currentColor" strokeWidth="3" />
          <rect x="244" y="66" width="92" height="14" rx="7" fill="#F59565" />
          <circle cx="266" cy="101" r="10" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <path d="M256 118c2-6 6-8 10-8s8 2 10 8" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M286 94h38M286 104h28M286 114h34" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </g>

        <g>
          <circle cx="86" cy="226" r="30" className="fill-[#E8F8EF] dark:fill-[#10301f]" stroke="currentColor" strokeWidth="4" />
          <path d="m74 226 8 8 16-16" fill="none" className="stroke-[#0E7A43] dark:stroke-[#3DDC84]" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m108 248 22 22" stroke="currentColor" strokeWidth="9" strokeLinecap="round" />
        </g>
        <ellipse cx="196" cy="296" rx="70" ry="7" fill="currentColor" opacity=".9" />
      </svg>
      <figcaption className="flex items-center gap-3 text-lg font-bold">
        <Icon name="shield-check" size={26} />
        {note}
      </figcaption>
    </figure>
  );
}
