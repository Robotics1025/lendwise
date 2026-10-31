import { NAV_LINKS, applyUrl, signInUrl } from "@/content/site";

import { Logo } from "./Logo";
import { MobileMenu } from "./MobileMenu";
import { ThemeToggle } from "./ThemeToggle";

/**
 * Navbar from the design (3:37 light, 236:8130 dark): a white pill 1300 px wide, 16 px from the
 * top, floating over the hero and staying in view while scrolling.
 */
export function SiteHeader() {
  const signIn = signInUrl();
  const apply = applyUrl();
  return (
    <header className="fw-header">
      <div className="mx-auto max-w-[1440px] px-3 pt-4 sm:px-6 xl:px-[70px]">
        <div className="fw-navbar relative flex h-[60px] items-center justify-between gap-2 rounded-[36px] px-4 sm:gap-4 sm:px-8 lg:h-[72px] xl:px-10">
          <a href="#top" className="rounded-button text-[var(--fw-logo)]">
            <Logo />
          </a>

          <nav aria-label="Main" className="hidden lg:block">
            <ul className="flex items-center gap-6 xl:gap-12">
              {NAV_LINKS.map((link, i) => (
                <li key={link.href} className="flex flex-col items-center gap-1">
                  <a
                    href={link.href}
                    aria-current={i === 0 ? "page" : undefined}
                    className="fw-nav-link font-dm font-dm-opsz text-[18px] leading-6 tracking-[0.5px] whitespace-nowrap xl:text-[24px]"
                  >
                    {link.label}
                  </a>
                  {i === 0 ? (
                    <img src="/images/figma/nav-underline.svg" alt="" width={49.5} height={1.5} className="block h-[1.5px] w-12" />
                  ) : null}
                </li>
              ))}
            </ul>
          </nav>

          <div className="hidden items-center gap-4 lg:flex xl:gap-6">
            <a href={signIn} className="fw-nav-link font-dm font-dm-opsz text-base tracking-[0.5px] whitespace-nowrap underline-offset-4 hover:underline">
              Sign in
            </a>
            <ThemeToggle />
            <a
              href={apply}
              className="font-dm font-dm-opsz inline-flex h-12 items-center rounded-[24px] bg-[var(--fw-green)] px-5 text-base leading-6 tracking-[0.5px] whitespace-nowrap text-[#111d2c]"
            >
              Apply Now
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
                  Apply Now
                </a>
              </div>
            </MobileMenu>
          </div>
        </div>
      </div>
    </header>
  );
}
