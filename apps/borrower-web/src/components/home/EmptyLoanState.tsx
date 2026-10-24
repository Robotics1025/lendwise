import Link from "next/link";
import { Icon, type IconName } from "../Icon";

/** Honest empty state for screens whose backend does not exist yet (no fake balances). */
export function EmptyLoanState({ title, icon = "wallet" }: { title: string; icon?: IconName }) {
  return (
    <section aria-labelledby="empty-title" className="card flex flex-col items-center px-6 py-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-mint-wash text-brand-green-text">
        <Icon name={icon} size={28} />
      </span>
      <h2 id="empty-title" className="mt-4 text-lg font-semibold">
        {title}
      </h2>
      <p className="mt-2 max-w-sm text-text-muted">
        Your loan details will appear here once your loan is active.
      </p>
      <Link href="/" className="link mt-6 inline-flex min-h-11 items-center">
        Back to Home
      </Link>
    </section>
  );
}
