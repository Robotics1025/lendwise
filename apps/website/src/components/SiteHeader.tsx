import { NAV_LINKS, applyUrl, signInUrl } from "@/content/site";

import { Logo } from "./Logo";
import { MobileMenu } from "./MobileMenu";
import { ThemeToggle } from "./ThemeToggle";

export function SiteHeader() {
  const signIn = signInUrl();
  const apply = applyUrl();
  return (
    <header className="site-header relative z-30 text-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <a href="#top" className="rounded-button">
          <Logo />
        </a>

        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className="nav-link">
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          <ThemeToggle />
          <a href={signIn} className="btn btn-outline-light">
            Sign in
          </a>
          <a href={apply} className="btn btn-mint">
            Apply now
          </a>
        </div>

        <div className="flex items-center gap-2 lg:hidden">
          <ThemeToggle />
          <MobileMenu>
          <nav aria-label="Main">
            <ul className="flex flex-col">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className="mobile-nav-link">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <a href={signIn} className="btn btn-outline-light">
              Sign in
            </a>
            <a href={apply} className="btn btn-mint">
              Apply now
            </a>
          </div>
          </MobileMenu>
        </div>
      </div>
    </header>
  );
}
