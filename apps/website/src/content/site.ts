/** Navigation shared by the header, mobile menu and footer. Anchors point to sections on the home page. */
export const NAV_LINKS = [
  { href: "/#top", label: "Home" },
  { href: "/#loans", label: "Services" },
  { href: "/#how-it-works", label: "How we work?" },
  { href: "/#about", label: "About Us" },
] as const;

/**
 * Borrowing happens in the mobile app; the website only informs. Every call to action
 * opens the app's store listing (placeholder until the app is published on Google Play).
 */
export const APP_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.lendwise.lendwise_mobile";

export function getAppUrl(): string {
  return APP_STORE_URL;
}
