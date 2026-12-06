import type { Metadata, Viewport } from "next";
import { DM_Sans, Inter, Poppins, Raleway } from "next/font/google";

import { FigmaSiteFooter } from "@/components/figma/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { THEME_INIT_SCRIPT } from "@/components/ThemeToggle";
import { BRAND } from "@/content/brand";

import "./globals.css";

// Fonts from the Figma design (TrendWise template), self-hosted at build by next/font.
// Raleway, DM Sans and Inter are variable fonts: one file each covers every weight used.
const raleway = Raleway({ subsets: ["latin"], variable: "--nf-raleway", display: "swap" });
const dmSans = DM_Sans({ subsets: ["latin"], variable: "--nf-dm-sans", display: "swap" });
const inter = Inter({ subsets: ["latin"], variable: "--nf-inter", display: "swap" });
const poppins = Poppins({ subsets: ["latin"], weight: ["400"], variable: "--nf-poppins", display: "swap" });

export const metadata: Metadata = {
  title: `${BRAND.name} — loans to your mobile money, with every shilling shown`,
  description: `${BRAND.tagline} See exactly what a loan costs before you apply.`,
};

// No maximum-scale: zoom is never disabled (WCAG 1.4.4).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F5F4FF",
};

// Worker build: rendered per request, because BACKEND_URL is a runtime Worker var on Cloudflare.
// Static build (`npm run build:static`, Firebase Hosting): read once at build time and exported as
// HTML, so changing it (or the published products) needs a rebuild.
export const dynamic = process.env.LENDWISE_STATIC_EXPORT === "1" ? "force-static" : "force-dynamic";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the theme script adds `dark` to <html> before React hydrates.
    <html
      lang="en"
      className={`${raleway.variable} ${dmSans.variable} ${inter.variable} ${poppins.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <div className="fw-page">
          <SiteHeader />
          <main id="main" tabIndex={-1} className="outline-none">
            {children}
          </main>
          <div className="fw-font-footer">
            <FigmaSiteFooter />
          </div>
        </div>
      </body>
    </html>
  );
}
