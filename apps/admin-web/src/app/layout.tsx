import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";

import { Toaster } from "@/components/ui/sonner";
import { SuccessOverlayHost } from "@/components/app/SuccessOverlay";
import { TooltipProvider } from "@/components/ui/tooltip";
import { BRAND } from "@/lib/brand";
import { THEME_INIT_SCRIPT } from "@/lib/theme";

import "./globals.css";

// Poppins (SIL Open Font License), self-hosted so builds never fetch fonts.
const poppins = localFont({
  src: [
    { path: "./fonts/poppins-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/poppins-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/poppins-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/poppins-700.woff2", weight: "700", style: "normal" },
    { path: "./fonts/poppins-800.woff2", weight: "800", style: "normal" },
  ],
  variable: "--font-poppins",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: `${BRAND.name} Console`, template: `%s · ${BRAND.name} Console` },
  description: "Staff console for loan requests, ID checks, loans and levels.",
  robots: { index: false, follow: false },
};

// No maximum-scale: zoom is never disabled (WCAG 1.4.4).
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#5954ff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the theme script adds `dark` to <html> before React hydrates.
    <html lang="en-UG" className={`${poppins.variable} font-sans`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        <TooltipProvider delayDuration={300}>{children}</TooltipProvider>
        <Toaster position="top-center" closeButton />
        <SuccessOverlayHost />
      </body>
    </html>
  );
}
