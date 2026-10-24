import type { Metadata } from "next";
import Link from "next/link";
import { currentActorId, devAuthEnabled } from "@/lib/session";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Loan Officer Portal",
  description: "Review and decide loan applications.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const actorId = await currentActorId();
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <a href="#main" className="skip-link">Skip to main content</a>
        {devAuthEnabled() && (
          <div className="bg-amber-300 px-4 py-1 text-center text-sm font-semibold text-amber-950">
            DEV ONLY: identity comes from an unverified dev cookie. Not for real applicants.
          </div>
        )}
        <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <Link href="/" className="text-lg font-bold">Loan Officer Portal</Link>
            <nav aria-label="Account" className="flex items-center gap-3 text-sm">
              {actorId ? (
                <span>
                  Signed in as <code className="font-mono">{actorId}</code>
                </span>
              ) : (
                <span>Not signed in</span>
              )}
              <Link href="/dev/sign-in" className="underline">
                {actorId ? "Switch officer (dev)" : "Dev sign-in"}
              </Link>
            </nav>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-4xl px-4 py-6" tabIndex={-1}>
          {children}
        </main>
      </body>
    </html>
  );
}
