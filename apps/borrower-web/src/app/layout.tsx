import type { Metadata, Viewport } from "next";
import { Arimo, IBM_Plex_Sans, Inter, Manrope } from "next/font/google";
import { BRAND } from "@/content/brand";
import { THEME_INIT_SCRIPT } from "@/components/ThemeToggle";
import { Toaster } from "@/components/Toaster";
import "./globals.css";

const plex = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex",
  display: "swap",
});

// Inter is the sign-in and sign-up design's font.
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
// Manrope is the onboarding design's font.
const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
// Arimo is the borrower dashboard design's font.
const arimo = Arimo({ subsets: ["latin"], variable: "--font-arimo", display: "swap" });

export const metadata: Metadata = {
  title: { default: BRAND.name, template: `%s · ${BRAND.name}` },
  description: "Apply for a loan, see every shilling it costs, and track your application.",
};

// No maximum-scale: zoom is never disabled (WCAG 1.4.4).
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#07213C" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: the theme script adds `dark` to <html> before React hydrates.
    <html lang="en-UG" className={`${plex.variable} ${inter.variable} ${manrope.variable} ${arimo.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-dvh">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
