import { Icon } from "../Icon";
import { SignOutButton } from "../SignOutButton";

/**
 * Profile behind the header avatar. A native <details> disclosure: works without JavaScript,
 * keyboard-operable, and announces its expanded state.
 */
export function AccountMenu({ accountLabel }: { accountLabel: string }) {
  return (
    <details className="group relative">
      <summary
        aria-label="Your account"
        className="flex size-11 cursor-pointer list-none items-center justify-center rounded-full bg-brand-navy-2 text-white ring-1 ring-white/30 hover:ring-brand-mint [&::-webkit-details-marker]:hidden"
      >
        <Icon name="user" size={22} />
      </summary>
      <div className="absolute right-0 mt-2 w-64 rounded-card border border-line bg-surface p-4 text-text shadow-3">
        <p className="text-sm text-text-muted">Signed in as</p>
        <p className="truncate font-semibold" title={accountLabel}>
          {accountLabel}
        </p>
        <div className="mt-4">
          <SignOutButton />
        </div>
      </div>
    </details>
  );
}
