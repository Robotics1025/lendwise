import type { Metadata } from "next";
import Link from "next/link";
import { BRAND } from "@/content/brand";
import "./globals.css";

// 404 for URLs that no route matches (experimental.globalNotFound in next.config.ts). It renders
// outside every layout. Under vinext, a plain not-found would render inside the (portal) layout,
// because "/" lives in that route group, and send signed-out visitors to /signin instead of 404.
export const metadata: Metadata = { title: `Page not found · ${BRAND.name}` };

export default function GlobalNotFound() {
  return (
    <html lang="en-UG">
      <body className="min-h-dvh">
        <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
          <h1 className="text-2xl font-semibold">Page not found</h1>
          <p>This page does not exist.</p>
          <Link href="/" className="underline">
            Go to {BRAND.name}
          </Link>
        </main>
      </body>
    </html>
  );
}
