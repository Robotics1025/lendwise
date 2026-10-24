/**
 * Legal identity and contact details shown on every page. Every value here needs owner/counsel
 * confirmation (docs/client-questions.md). "[TBC]" is a deliberate, visible placeholder:
 * scripts/check-placeholders.mjs fails any production build while one remains.
 */
export const LEGAL = {
  entityName: "[TBC]",
  umraLicence: "[TBC]",
  companyNumber: "[TBC]",
  pdpoRegistration: "[TBC]",
  address: "[TBC]",
  phone: "[TBC]",
  whatsapp: "[TBC]",
  email: "[TBC]",
  ratesAsOf: "[TBC]",
} as const;

export type LegalField = keyof typeof LEGAL;
