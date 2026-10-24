import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { SignOutButton } from "@/components/SignOutButton";
import { getDevBorrowerId, isDevAuthEnabled } from "@/lib/server/dev-auth";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Borrower portal", template: "%s · Borrower portal" },
  description: "Apply for a loan and track your application.",
};

// Session-dependent header: always render per request.
export const dynamic = "force-dynamic";

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const borrowerId = await getDevBorrowerId();
  const devAuth = isDevAuthEnabled();
  return (
    <html lang="en-UG">
      <body className="min-h-screen antialiased">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        {devAuth ? (
          <div className="dev-banner" role="note">
            DEV ONLY: identity is not verified. Do not enter real personal or financial data.
          </div>
        ) : null}
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <Link href="/" className="text-lg font-semibold text-slate-900 focus-visible:outline-offset-4">
              Borrower portal
            </Link>
            <nav aria-label="Main">
              <ul className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                {borrowerId ? (
                  <>
                    <li>
                      <Link href="/apply" className="link">
                        Apply
                      </Link>
                    </li>
                    <li>
                      <Link href="/applications" className="link">
                        My applications
                      </Link>
                    </li>
                    <li className="text-slate-600">
                      Signed in as <span className="font-medium text-slate-900">{borrowerId}</span>
                    </li>
                    <li>
                      <SignOutButton />
                    </li>
                  </>
                ) : (
                  <li>
                    <Link href="/dev-sign-in" className="link">
                      Dev sign-in
                    </Link>
                  </li>
                )}
              </ul>
            </nav>
          </div>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-4 py-8">
          {children}
        </main>
      </body>
    </html>
  );
}
