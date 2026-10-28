import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Plus_Jakarta_Sans } from "next/font/google";

import { MobileCtaBar } from "@/components/MobileCtaBar";
import { RegulatoryStrip } from "@/components/RegulatoryStrip";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { THEME_INIT_SCRIPT } from "@/components/ThemeToggle";
import { BRAND } from "@/content/brand";

import "./globals.css";

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

export const metadata: Metadata = {
  title: `${BRAND.name} — loans to your mobile money, with every shilling shown`,
  description: `${BRAND.tagline} See exactly what a loan costs before you apply.`,
};

// No maximum-scale: zoom is never disabled (WCAG 1.4.4).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#07213C",
};

// Rendered per request: BORROWER_PORTAL_URL (and BACKEND_URL) are runtime settings, Worker vars on
// Cloudflare, so the portal links must not be frozen into HTML prerendered at build time.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the theme script adds `dark` to <html> before React hydrates.
    <html lang="en" className={`${plex.variable} ${jakarta.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <div id="top" className="on-dark bg-brand-navy">
          <RegulatoryStrip />
          <SiteHeader />
        </div>
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
        <div className="on-dark">
          <SiteFooter />
        </div>
        <div className="on-dark">
          <MobileCtaBar />
        </div>
      </body>
    </html>
  );
}
