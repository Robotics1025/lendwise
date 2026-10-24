/**
 * Simplified drawing of a Ugandan National ID card that points at the NIN and the card number.
 * Not a copy of the real card; only where the two numbers sit.
 */
export function CardDiagram({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 240 150" role="img" aria-labelledby="card-diagram-title" className={className}>
      <title id="card-diagram-title">
        National ID card: your NIN and the 9-digit card number are printed on the front, under your details.
      </title>
      <rect x="1" y="1" width="238" height="148" rx="12" fill="var(--color-surface)" stroke="var(--line)" strokeWidth="2" />
      <rect x="1" y="1" width="238" height="26" rx="12" fill="var(--color-brand-navy)" />
      <rect x="1" y="16" width="238" height="11" fill="var(--color-brand-navy)" />
      <text x="16" y="19" fontSize="10" fontWeight="700" fill="#fff">REPUBLIC OF UGANDA · NATIONAL ID</text>
      <rect x="16" y="38" width="48" height="60" rx="6" fill="var(--color-surface-raised)" stroke="var(--line)" />
      <circle cx="40" cy="60" r="11" fill="var(--line)" />
      <path d="M22 96c3-12 33-12 36 0" fill="var(--line)" />
      <rect x="76" y="40" width="90" height="6" rx="3" fill="var(--line)" />
      <rect x="76" y="54" width="70" height="6" rx="3" fill="var(--line)" />
      <rect x="76" y="68" width="80" height="6" rx="3" fill="var(--line)" />
      <rect x="72" y="84" width="150" height="22" rx="5" fill="none" stroke="var(--color-accent-coral)" strokeWidth="2" />
      <text x="78" y="99" fontSize="10" fill="var(--color-text)" fontWeight="700">NIN  CM90 0123 4567 AB</text>
      <rect x="72" y="112" width="150" height="22" rx="5" fill="none" stroke="var(--color-brand-mint)" strokeWidth="2.5" />
      <text x="78" y="127" fontSize="10" fill="var(--color-text)" fontWeight="700">CARD NO.  012345678</text>
    </svg>
  );
}
