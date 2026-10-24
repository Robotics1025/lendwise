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
        aria-label="Your account"
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full bg-brand-navy font-semibold text-white ring-2 ring-transparent hover:ring-brand-mint dark:bg-brand-navy-2 [&::-webkit-details-marker]:hidden"
      >
        {initials ? <span aria-hidden="true">{initials}</span> : <Icon name="user" size={22} />}
      </summary>
      <div className="absolute right-0 mt-2 w-64 rounded-card border border-line bg-surface p-4 text-text shadow-3">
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
