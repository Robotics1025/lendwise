/** Navigation shared by the header, mobile menu and footer. Anchors are sections on the home page. */
export const NAV_LINKS = [
  { href: "#top", label: "Home" },
  { href: "#about", label: "About" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#loans", label: "Loans" },
  { href: "#contact", label: "Contact" },
] as const;

/** Honesty-first secondary call to action: every fee is published before anyone applies. */
export const COST_CTA = { href: "#fees", label: "See all our fees" } as const;

function portalUrl(): string {
  return (process.env.BORROWER_PORTAL_URL || "http://localhost:3000").replace(/\/+$/, "");
}

/** Borrower portal sign-in (server-side env so it can differ per deployment). */
export function signInUrl(): string {
  return `${portalUrl()}/signin`;
}

/** "Apply now" starts with creating an account; the portal continues to the application. */
export function applyUrl(): string {
  return `${portalUrl()}/signup`;
}
