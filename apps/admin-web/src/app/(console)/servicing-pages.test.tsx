import type { Role } from "@lendwise/api-types";
import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import { staffMe } from "@/test/fixtures";

const who = vi.hoisted(() => ({ roles: [] as string[] }));
vi.mock("@/lib/server/page", () => ({ currentMe: async () => staffMe(who.roles as Role[]) }));

import AuditLogPage from "./audit-log/page";
import CollectionsPage from "./collections/page";
import CustomerPage from "./customers/[id]/page";
import CustomersPage from "./customers/page";
import LoanDetailPage from "./loans/[id]/page";
import LoansPage from "./loans/page";
import PaymentsPage from "./payments/page";

const none = { searchParams: Promise.resolve({}) };
const id = { params: Promise.resolve({ id: "x-1" }) };

async function pageFor(roles: Role[], make: () => Promise<ReactElement>) {
  who.roles = roles;
  return make();
}

describe("servicing pages: role gates (the backend enforces the same sets)", () => {
  it.each([
    ["Loans", () => LoansPage(none)],
    ["Loans", () => LoanDetailPage(id)],
    ["Payments", () => PaymentsPage()],
    ["Collections", () => CollectionsPage()],
    ["Customers", () => CustomersPage()],
    ["Customers", () => CustomerPage(id)],
  ] as const)("%s is closed to product managers and admins", async (area, make) => {
    render(await pageFor(["product_manager", "admin"], make));
    expect(screen.getByText(`${area} isn't available for your role`)).toBeInTheDocument();
  });

  it("the audit log is closed to loan officers and operations", async () => {
    render(await pageFor(["loan_officer", "operations"], () => AuditLogPage(none)));
    expect(screen.getByText("Audit log isn't available for your role")).toBeInTheDocument();
  });

  it("opens each page for the roles that may read it", async () => {
    for (const [roles, make] of [
      [["loan_officer"], () => LoansPage({ searchParams: Promise.resolve({ status: "overdue" }) })],
      [["operations"], () => PaymentsPage()],
      [["auditor"], () => CollectionsPage()],
      [["credit_manager"], () => CustomersPage()],
      [["admin"], () => AuditLogPage(none)],
    ] as const) {
      const element = await pageFor([...roles], make);
      expect(element.type).not.toBe("div");
      expect((element.props as { area?: string }).area).toBeUndefined();
    }
    const loans = await pageFor(["loan_officer"], () => LoansPage({ searchParams: Promise.resolve({ status: "overdue" }) }));
    expect((loans.props as { initialFilter: string }).initialFilter).toBe("overdue");
    const bad = await pageFor(["loan_officer"], () => LoansPage({ searchParams: Promise.resolve({ status: "nope" }) }));
    expect((bad.props as { initialFilter: string }).initialFilter).toBe("all");
  });
});
