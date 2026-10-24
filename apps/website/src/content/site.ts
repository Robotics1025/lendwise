/** Navigation shared by the header, mobile menu and footer. Anchors are sections on the home page. */
export const NAV_LINKS = [
  { href: "#top", label: "Home" },
  { href: "#about", label: "About" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#loans", label: "Loans" },
  { href: "#contact", label: "Contact" },
] as const;

/** Honesty-first call to action: see the full cost before giving any personal data. */
export const COST_CTA = { href: "#calculator", label: "Check your loan cost" } as const;

function portalUrl(): string {
  return (process.env.BORROWER_PORTAL_URL || "http://localhost:3000").replace(/\/+$/, "");
}

/** Borrower portal sign-in (server-side env so it can differ per deployment). */
export function signInUrl(): string {
  return portalUrl();
}

/** Borrower portal application form. */
export function applyUrl(): string {
  return `${portalUrl()}/apply`;
}
