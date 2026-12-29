/**
 * Legal identity and contact details shown on every page. Every value here needs owner/counsel
 * confirmation (docs/client-questions.md). "[TBC]" is a deliberate, visible placeholder:
 * scripts/check-placeholders.mjs fails any production build while one remains.
 * DRAFT policy texts (privacy, terms, loan agreement, cookies) are in docs/legal; no page renders
 * them yet. The `[TBC]` values here are the same facts as their `[TBC: ...]` placeholders.
 */
export const LEGAL = {
  entityName: "Goodison Park Company Limited",
  umraLicence: "[TBC]",
  companyNumber: "[TBC]",
  pdpoRegistration: "[TBC]",
  address: "New Portbell Road, UICT – Nakawa Campus, P.O. Box 101366, Kampala, Uganda",
  phone: "+256 754 739217",
  whatsapp: "+256 754 739217",
  email: "support@goodisonparkservices.com",
  ratesAsOf: "[TBC]",
} as const;

export type LegalField = keyof typeof LEGAL;
