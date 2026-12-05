import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";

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
  title: { default: "LendWise", template: "%s · LendWise" },
  description: "LendWise loan management.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#5954ff" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-UG" className={poppins.variable}>
      <body className="min-h-dvh font-sans antialiased">{children}</body>
    </html>
  );
}
