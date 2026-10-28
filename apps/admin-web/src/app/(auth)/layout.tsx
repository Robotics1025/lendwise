import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { BRAND } from "@/lib/brand";

/**
 * Staff sign-in shell in the borrower portal's Mailtrap-style layout: logo left, theme right.
 * No "Sign up": staff accounts are created by an admin.
 */
export default function AuthLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-dvh flex-col bg-surface">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Logo />
          <ThemeToggle />
        </div>
      </header>
      <main id="main" tabIndex={-1} className="flex flex-1 items-start outline-none lg:items-center">
        <div className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-10 sm:px-6 lg:grid-cols-2 lg:gap-20 lg:py-16">{children}</div>
      </main>
      <footer className="border-t border-line">
        <p className="mx-auto max-w-6xl px-4 py-5 text-xs text-text-muted sm:px-6">
          {BRAND.name} staff console. Authorised staff only; every sign-in and decision is recorded.
        </p>
      </footer>
    </div>
  );
}
