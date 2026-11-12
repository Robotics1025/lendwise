import { describe, expect, it } from "vitest";

import { isActive, navFor, NAV_GROUPS, NAV_ITEMS, pageTitle } from "./nav";
import { can } from "./roles";

const labels = (roles: Parameters<typeof navFor>[0]) => navFor(roles).flatMap((g) => g.items.map((i) => i.label));

describe("role-aware navigation", () => {
  it("loan officers see origination, not Staff", () => {
    const l = labels(["loan_officer"]);
    expect(l).toEqual(expect.arrayContaining(["Home", "Applications", "ID checks", "Products", "Loans", "Customers"]));
    expect(l).not.toContain("Staff");
    expect(l).not.toContain("Audit log");
  });
  it("auditors see Applications, ID checks and Audit log, and cannot draft products", () => {
    const l = labels(["auditor"]);
    expect(l).toEqual(expect.arrayContaining(["Applications", "ID checks", "Audit log", "Products"]));
    expect(can(["auditor"], "draftProducts")).toBe(false);
    expect(can(["auditor"], "decideApplications")).toBe(false);
    expect(can(["auditor"], "identityDocuments")).toBe(false);
  });
  it("only admins see Staff", () => {
    expect(labels(["admin"])).toContain("Staff");
    expect(labels(["credit_manager", "product_approver"])).not.toContain("Staff");
  });
  it("product people see Products but not Applications", () => {
    const l = labels(["product_manager"]);
    expect(l).toContain("Products");
    expect(l).not.toContain("Applications");
  });
  it("Borrowing limits sits under Credit for policy and credit roles only", () => {
    const credit = navFor(["credit_manager"]).find((g) => g.title === "Credit");
    expect(credit?.items.map((i) => [i.label, i.href])).toEqual([
      ["Borrowing limits", "/limits"],
      ["Portfolio", "/portfolio"],
    ]);
    expect(navFor(["product_approver"]).find((g) => g.title === "Credit")?.items.map((i) => i.label)).toEqual(["Borrowing limits"]);
    expect(labels(["product_approver"])).toContain("Borrowing limits");
    expect(labels(["loan_officer"])).not.toContain("Borrowing limits");
    expect(can(["credit_manager"], "adjustLimits")).toBe(true);
    expect(can(["loan_officer"], "adjustLimits")).toBe(false);
    expect(can(["loan_officer"], "borrowerLimits")).toBe(true);
    expect(can(["product_manager"], "approveLimitPolicies")).toBe(false);
  });
  it("Support sits under Service for every support reader, auditors included", () => {
    for (const role of ["operations", "loan_officer", "credit_manager", "admin", "auditor"] as const) {
      expect(navFor([role]).find((g) => g.title === "Service")?.items.map((i) => i.href)).toContain("/support");
    }
    expect(labels(["product_manager"])).not.toContain("Support");
  });
  it("the top bar title follows the deepest matching nav item", () => {
    expect(pageTitle("/")).toBe("Home");
    expect(pageTitle("/support/t-1")).toBe("Support");
    expect(pageTitle("/applications/app-1")).toBe("Applications");
    expect(pageTitle("/nowhere")).toBe("Console");
  });
  it("borrowers see nothing", () => {
    expect(navFor(["borrower"])).toEqual([]);
  });
  it("every area is live: nothing is left under Coming soon", () => {
    expect(NAV_ITEMS.filter((i) => i.phase !== "mvp")).toEqual([]);
    expect(NAV_GROUPS.map((g) => g.title)).not.toContain("Coming soon");
  });
  it("loan officers see Loans, Payments and Collections like the backend's loan readers", () => {
    const servicing = navFor(["loan_officer"]).find((g) => g.title === "Servicing");
    expect(servicing?.items.map((i) => i.href)).toEqual(["/loans", "/payments", "/collections"]);
    expect(labels(["admin"])).toEqual(expect.arrayContaining(["Staff", "Audit log", "Support"]));
    expect(labels(["admin"])).not.toContain("Loans");
  });
  it("Home is only active on /", () => {
    const home = NAV_ITEMS[0];
    expect(isActive(home, "/")).toBe(true);
    expect(isActive(home, "/applications")).toBe(false);
    expect(isActive(NAV_ITEMS[1], "/applications/app-1")).toBe(true);
  });
});
