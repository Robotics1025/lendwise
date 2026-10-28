import { vi } from "vitest";

/** Shared next/navigation and next/link stand-ins for component tests. */
export const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() };
export const nav = { pathname: "/", search: "" };

vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

/** Hard navigations (after sign-in / sign-out) are recorded here instead of leaving the page. */
export const hardNav = vi.fn();
vi.mock("@/lib/navigate", () => ({ navigateHard: (url: string) => hardNav(url) }));
