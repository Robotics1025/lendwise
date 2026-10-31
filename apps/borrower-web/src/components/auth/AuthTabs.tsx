import Link from "next/link";

/** The design's Sign In / Sign Up switch. Each tab is a link to its page. */
export function AuthTabs({ active, signinHref = "/signin" }: { active: "signin" | "signup"; signinHref?: string }) {
  return (
    <nav aria-label="Sign in or sign up" className="af-tabs">
      <Link href={signinHref} className="af-tab" aria-current={active === "signin" ? "page" : undefined}>
        Sign In
      </Link>
      <Link href="/signup" className="af-tab" aria-current={active === "signup" ? "page" : undefined}>
        Sign Up
      </Link>
    </nav>
  );
}
