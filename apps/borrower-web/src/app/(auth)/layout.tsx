import Link from "next/link";

import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BRAND } from "@/content/brand";

/** Sign-up / sign-in shell, modelled on Mailtrap's: logo left, "Log in" and "Sign up" right. */
export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href={process.env.WEBSITE_URL ?? "/"} aria-label={`${BRAND.name} home`} className="rounded-button">
            <Logo />
          </Link>
          <nav aria-label="Account" className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <Link href="/signin" className="btn btn-outline min-h-11 px-4">
              Log in
            </Link>
            <Link href="/signup" className="btn btn-mint min-h-11 px-4">
              Sign up
            </Link>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 items-start outline-none lg:items-center">
        <div className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:py-16">
          {children}
        </div>
      </main>
      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-text-muted sm:px-6">
          {BRAND.name} is regulated by the Uganda Microfinance Regulatory Authority (UMRA). We never ask for your
          Mobile Money PIN.
        </p>
      </footer>
    </div>
  );
}
