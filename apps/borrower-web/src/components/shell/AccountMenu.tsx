import Link from "next/link";
import { Icon } from "../Icon";
import { SignOutButton } from "../SignOutButton";

/**
 * Profile behind the header avatar. A native <details> disclosure: works without JavaScript,
 * keyboard-operable, and announces its expanded state.
 */
export function AccountMenu({ accountLabel, initials }: { accountLabel: string; initials: string }) {
  return (
    <details className="group relative">
      <summary
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full bg-brand-mint font-semibold text-brand-navy ring-2 ring-transparent hover:ring-white/60 [&::-webkit-details-marker]:hidden"
      >
        {/* Visible initials start the accessible name ("SN Your account"), as WCAG 2.5.3 asks. */}
        {initials ? <span>{initials}</span> : <Icon name="user" size={22} />}
        <span className="sr-only"> Your account</span>
      </summary>
      <div className="absolute right-0 z-40 mt-2 w-64 rounded-card border border-line bg-surface p-4 text-text shadow-3">
        <p className="text-sm text-text-muted">Signed in as</p>
        <p className="truncate font-semibold" title={accountLabel}>
          {accountLabel}
        </p>
        <Link href="/profile" className="link mt-3 inline-flex min-h-11 items-center">
          Your profile
        </Link>
        <div className="mt-2">
          <SignOutButton />
        </div>
      </div>
    </details>
  );
}
