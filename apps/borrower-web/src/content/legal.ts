/**
 * Legal identity, contact details and policy wording shown to borrowers. Every value needs
 * owner/counsel confirmation (docs/client-questions.md). "[TBC]" is a deliberate, visible
 * placeholder, matching apps/website/src/content/legal.ts.
 * DRAFT policy texts (privacy, terms, loan agreement, cookies) are in docs/legal; no page renders
 * them yet. The `[TBC]` values here are the same facts as their `[TBC: ...]` placeholders.
 */
export const LEGAL = {
  umraLicence: "[TBC]",
  phone: "[TBC]",
  whatsapp: "[TBC]",
  email: "[TBC]",
} as const;

/** UMRA's published complaint channels (Digital Lending Guidelines 2024, back page). */
export const UMRA = {
  phone: "0800 111 449",
  email: "complaints@umra.go.ug",
} as const;

/**
 * Late and early repayment wording. The amounts are policy values that are not in the API yet
 * (contract gap reported in C8), so the portal states only the rules the website already states.
 */
export const REPAYMENT_RULES = {
  late:
    "Only if a payment is late. Late charges are simple interest only, never compounded, and capped as UMRA rules require. Talk to us early: we never contact your family or friends.",
  early:
    "You can repay part or all of your loan early at any time. Early repayment is your legal right.",
} as const;
