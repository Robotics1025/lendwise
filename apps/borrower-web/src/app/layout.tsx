import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import { BRAND } from "@/content/brand";
import { isDevAuthEnabled } from "@/lib/server/dev-auth";
import "./globals.css";

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: "Apply for a loan, see every shilling it costs, and track your application.",
};

// No maximum-scale: zoom is never disabled (WCAG 1.4.4).
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#07213C" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-UG" className={plex.variable}>
      <body className="min-h-dvh">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        {isDevAuthEnabled() ? (
          <div className="dev-banner" role="note">
            DEV ONLY: identity is not verified. Do not enter real personal or financial data.
          </div>
        ) : null}
        {children}
      </body>
    </html>
  );
}
