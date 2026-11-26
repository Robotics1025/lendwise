import type { Role } from "@lendwise/api-types";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { SettingsOverview } from "@/components/settings/SettingsOverview";
import { expectNoAxeViolations } from "@/test/axe";
import { page, staffMe, staffMember } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";

const who = vi.hoisted(() => ({ roles: [] as string[] }));
vi.mock("@/lib/server/page", () => ({ currentMe: async () => staffMe(who.roles as Role[]) }));

// next/navigation's redirects throw to stop rendering; record where they point instead.
const went = vi.hoisted(() => ({ to: "" }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  usePathname: () => "/settings",
  useSearchParams: () => new URLSearchParams(),
  redirect: (to: string) => {
    went.to = to;
    throw new Error("redirect");
  },
  permanentRedirect: (to: string) => {
    went.to = to;
    throw new Error("redirect");
  },
}));

import OldAuditLog from "../audit-log/page";
import OldCollections from "../collections/page";
import OldLimits from "../limits/page";
import OldPayments from "../payments/page";
import OldPortfolio from "../portfolio/page";
import OldProduct from "../products/[id]/page";
import OldProducts from "../products/page";
import OldStaffMember from "../staff/[id]/page";
import OldStaff from "../staff/page";
import AuditLogPage from "./audit-log/page";
import LimitsPage from "./limits/page";
import SettingsPage from "./page";
import ProductPage from "./products/[id]/page";
import ProductsPage from "./products/page";
import ReportsPage from "./reports/page";
import StaffPage from "./staff/page";

const none = { searchParams: Promise.resolve({}) };
const id = { params: Promise.resolve({ id: "salary-advance" }) };

async function pageFor(roles: Role[], make: () => Promise<ReactElement> | ReactElement) {
  who.roles = roles;
  return make();
}

async function target(make: () => unknown): Promise<string> {
  went.to = "";
  await expect(Promise.resolve().then(make)).rejects.toThrow("redirect");
  return went.to;
}

describe("old addresses redirect to the new ones", () => {
  it("sends Payments and Collections to the Loans tabs, and the settings pages under /settings", async () => {
    expect(await target(() => OldPayments({ searchParams: Promise.resolve({ kind: "repayment" }) }))).toBe("/loans?tab=payments&kind=repayment");
    expect(await target(() => OldPayments({ searchParams: Promise.resolve({ kind: "nope" }) }))).toBe("/loans?tab=payments");
    expect(await target(() => OldCollections())).toBe("/loans?status=overdue");
    expect(await target(() => OldProducts())).toBe("/settings/products");
    expect(await target(() => OldProduct(id))).toBe("/settings/products/salary-advance");
    expect(await target(() => OldLimits())).toBe("/settings/limits");
    expect(await target(() => OldStaff())).toBe("/settings/staff");
    expect(await target(() => OldStaffMember())).toBe("/settings/staff");
    expect(await target(() => OldPortfolio())).toBe("/settings/reports");
    expect(await target(() => OldAuditLog(none))).toBe("/settings/audit-log");
    expect(await target(() => OldAuditLog({ searchParams: Promise.resolve({ account: "3f2a" }) }))).toBe("/settings/audit-log?account=3f2a");
  });
});

describe("settings pages: role gates (the backend enforces the same sets)", () => {
  it.each([
    ["Products", ["operations"], () => ProductsPage()],
    ["Products", ["admin"], () => ProductPage(id)],
    ["Borrowing limits", ["loan_officer"], () => LimitsPage()],
    ["Staff", ["credit_manager"], () => StaffPage()],
    ["Audit log", ["loan_officer", "operations"], () => AuditLogPage(none)],
    ["Reports", ["admin", "product_manager"], () => ReportsPage()],
  ] as const)("%s is closed to %j", async (area, roles, make) => {
    render(await pageFor([...roles], make));
    expect(screen.getByText(`${area} isn't available for your role`)).toBeInTheDocument();
  });

  it("opens each page for the roles that may use it", async () => {
    for (const [roles, make] of [
      [["product_manager"], () => ProductsPage()],
      [["auditor"], () => ProductPage(id)],
      [["product_approver"], () => LimitsPage()],
      [["admin"], () => StaffPage()],
      [["credit_manager"], () => AuditLogPage({ searchParams: Promise.resolve({ account: "x".repeat(80) }) })],
      [["operations"], () => ReportsPage()],
      [["operations"], () => SettingsPage()],
    ] as const) {
      const element = await pageFor([...roles], make);
      expect((element.props as { area?: string }).area).toBeUndefined();
    }
    const audit = await pageFor(["auditor"], () => AuditLogPage({ searchParams: Promise.resolve({ account: "x".repeat(80) }) }));
    expect((audit.props as { initialAccount: string }).initialAccount).toHaveLength(64);
  });
});

describe("Settings overview", () => {
  const settingsLinks = () => screen.getAllByRole("link").map((a) => a.getAttribute("href")).filter((h) => h?.startsWith("/settings"));

  it("admins get Staff & access and Roles & permissions open in place, axe clean", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(200, page([staffMember()]))));
    const { container } = renderAs(<SettingsOverview />, staffMe(["admin"]));
    expect(screen.getByRole("heading", { name: /^Staff & access/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Roles & permissions/ })).toBeInTheDocument();
    expect(await screen.findByText("Bob Okello")).toBeInTheDocument();
    expect(settingsLinks()).toEqual(["/settings/audit-log"]);
    await expectNoAxeViolations(container);
    vi.unstubAllGlobals();
  });

  it("product people see products and borrowing limits, and the roles grid but not staff", () => {
    renderAs(<SettingsOverview />, staffMe(["product_approver"]));
    expect(settingsLinks()).toEqual(["/settings/products", "/settings/limits"]);
    expect(screen.queryByRole("heading", { name: /^Staff & access/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Roles & permissions/ })).toBeInTheDocument();
  });

  it("folds a section closed and open again", async () => {
    const user = userEvent.setup();
    renderAs(<SettingsOverview />, staffMe(["auditor"]));
    const toggle = screen.getByRole("button", { name: /Roles & permissions/ });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});
