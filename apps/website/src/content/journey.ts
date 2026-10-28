/**
 * Illustrative figures for the animated phone in the hero (UGX 750,000 over 6 months at the
 * working default 2.5%/month reducing). It is an illustration of the journey, not an offer; real
 * figures come from the loan system when you apply. Recompute if the default pricing changes.
 */
export const JOURNEY = {
  amount: "750000",
  term: 6,
  termUnit: "month",
  totalRepayable: "816975",
  totalInterest: "66975",
  phoneHint: "0772",
} as const;
