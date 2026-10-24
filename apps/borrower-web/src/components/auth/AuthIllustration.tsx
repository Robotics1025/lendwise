import { Icon } from "../Icon";

/**
 * Decorative illustration for the sign-up/sign-in pages, in the spirit of Mailtrap's: a soft blob
 * with objects floating on it — here a phone receiving mobile money, coins and a receipt.
 * Brand palette only (navy, mint, coral); outlines use currentColor so it works in both themes.
 */
export function AuthIllustration({ note = "No hidden fees" }: { note?: string }) {
  return (
    <figure className="flex flex-col items-center gap-6 text-brand-navy dark:text-text">
      <svg viewBox="0 0 360 320" role="img" aria-label="A phone receiving money by mobile money, with coins and a receipt" className="w-full max-w-[380px]">
        <path
          d="M64 168c-14-62 30-118 98-128 70-10 140 18 158 82 18 63-18 136-90 152-73 16-152-41-166-106Z"
          className="fill-[#FCD9C4] dark:fill-[#3a2a22]"
        />
        {/* dashed motion trail, as in Mailtrap's illustration */}
        <path d="M40 120c-18 18-14 40 6 50" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="5 6" strokeLinecap="round" />
        <circle cx="54" cy="106" r="7" fill="none" stroke="currentColor" strokeWidth="2" />

        {/* phone */}
        <g transform="rotate(-8 180 160)">
          <rect x="128" y="58" width="112" height="210" rx="18" className="fill-white dark:fill-[#0B1724]" stroke="currentColor" strokeWidth="3" />
          <rect x="164" y="68" width="40" height="7" rx="3.5" fill="currentColor" />
          <rect x="142" y="92" width="84" height="56" rx="10" fill="#22D172" />
          <path d="m168 120 10 10 22-22" fill="none" stroke="#07213C" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
          <text x="184" y="174" textAnchor="middle" fontSize="13" fontWeight="700" fill="currentColor">UGX 750,000</text>
          <text x="184" y="192" textAnchor="middle" fontSize="10" fill="currentColor" opacity=".75">sent to MoMo</text>
          <rect x="146" y="214" width="76" height="22" rx="11" fill="#07213C" />
          <text x="184" y="229" textAnchor="middle" fontSize="10" fontWeight="700" fill="#22D172">All fees shown</text>
        </g>

        {/* receipt */}
        <g transform="rotate(10 290 110)">
          <path d="M262 62h58v88l-7-5-7 5-7-5-7 5-7-5-7 5-7-5-9 5Z" className="fill-white dark:fill-[#0B1724]" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
          <path d="M274 84h34M274 98h26M274 112h30" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <path d="M274 128h18" stroke="#F59565" strokeWidth="4" strokeLinecap="round" />
        </g>

        {/* coins */}
        <g>
          <ellipse cx="86" cy="246" rx="30" ry="10" fill="#F59565" stroke="currentColor" strokeWidth="3" />
          <path d="M56 236v10c0 5.5 13.4 10 30 10s30-4.5 30-10v-10" fill="#F59565" stroke="currentColor" strokeWidth="3" />
          <ellipse cx="86" cy="236" rx="30" ry="10" fill="#FBB48F" stroke="currentColor" strokeWidth="3" />
          <ellipse cx="102" cy="214" rx="24" ry="8" fill="#22D172" stroke="currentColor" strokeWidth="3" />
          <path d="M78 206v8c0 4.4 10.7 8 24 8s24-3.6 24-8v-8" fill="#22D172" stroke="currentColor" strokeWidth="3" />
          <ellipse cx="102" cy="206" rx="24" ry="8" fill="#7FE8AE" stroke="currentColor" strokeWidth="3" />
        </g>
        <ellipse cx="196" cy="296" rx="70" ry="7" fill="currentColor" opacity=".9" />
      </svg>
      <figcaption className="flex items-center gap-3 text-lg font-bold">
        <Icon name="receipt" size={26} />
        {note}
      </figcaption>
    </figure>
  );
}
