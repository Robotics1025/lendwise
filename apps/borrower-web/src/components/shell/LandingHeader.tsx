import Link from "next/link";
import { BRAND } from "@/content/brand";
import { Icon } from "../Icon";
import { Logo } from "../Logo";
import { ThemeToggle } from "../ThemeToggle";

/**
 * The landing page's header (white rounded pill floating at the top), used on the full Apply page
 * instead of the portal's dark sidebar and top bar, so applying feels like one continuous journey
 * from the website.
 */
export function LandingHeader({ websiteUrl }: { websiteUrl: string }) {
  return (
    <header className="sticky top-0 z-30 px-3 pt-4 sm:px-6">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 rounded-full border border-line bg-surface px-4 shadow-2 sm:px-8">
        <a href={websiteUrl} aria-label={`${BRAND.name} home`} className="rounded-button text-brand-navy dark:text-text">
          <Logo />
        </a>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-4">
          <a href={websiteUrl} className="hidden min-h-11 items-center px-2 font-medium text-text-muted hover:text-text sm:inline-flex">
            Home
          </a>
          <Link href="/help" className="hidden min-h-11 items-center px-2 font-medium text-text-muted hover:text-text sm:inline-flex">
            Help
          </Link>
          <ThemeToggle />
          <Link href="/" className="btn-primary min-h-11 gap-1.5 rounded-full px-4 text-sm sm:px-5">
            <Icon name="arrow-left" size={18} />
            <span className="hidden sm:inline">My dashboard</span>
            <span className="sm:hidden">Dashboard</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
