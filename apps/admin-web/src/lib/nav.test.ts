import type { Role } from "@lendwise/api-types";
import { describe, expect, it } from "vitest";

import { breadcrumbsFor, isLinkActive, linksFor, NAV, navFor, pageTitle } from "./nav";
import { can } from "./roles";

const sections = (roles: readonly Role[]) => navFor(roles).map((s) => s.label);
const pages = (roles: readonly Role[]) => linksFor(roles).map((l) => l.label);
const itemsOf = (roles: readonly Role[], section: string) => navFor(roles).find((s) => s.label === section)?.items?.map((i) => [i.label, i.href]);

describe("the five-item menu", () => {
  it("has exactly Home, Loans, Customers, Chats and Settings in that order", () => {
    expect(NAV.map((s) => s.label)).toEqual(["Home", "Loans", "Customers", "Chats", "Settings"]);
  });

  it("maps every page to today's routes", () => {
    expect(linksFor(["loan_officer", "credit_manager", "operations", "auditor", "admin", "product_manager", "product_approver"]).map((l) => [l.label, l.href])).toEqual([
      ["Home", "/"],
      ["All loans", "/loans"],
      ["New requests", "/requests"],
      ["Payments", "/loans?tab=payments"],
      ["Late payers", "/loans?tab=late"],
      ["Customers", "/customers"],
      ["Chats", "/chats"],
      ["All settings", "/settings"],
      ["Products", "/settings/products"],
      ["Borrowing limits", "/settings/limits"],
      ["Staff", "/settings/staff"],
      ["Audit log", "/settings/audit-log"],
      ["Reports", "/settings/reports"],
    ]);
  });

  it("loan officers get requests, loans, customers and chats, but not Staff or the audit log", () => {
    expect(sections(["loan_officer"])).toEqual(["Home", "Loans", "Customers", "Chats", "Settings"]);
    expect(itemsOf(["loan_officer"], "Loans")?.map(([label]) => label)).toContain("New requests");
    expect(itemsOf(["loan_officer"], "Settings")).toEqual([
      ["All settings", "/settings"],
      ["Products", "/settings/products"],
      ["Reports", "/settings/reports"],
    ]);
    expect(pages(["loan_officer"])).not.toContain("Staff");
    expect(pages(["loan_officer"])).not.toContain("Audit log");
    expect(pages(["loan_officer"])).not.toContain("Borrowing limits");
  });

  it("auditors read requests and the audit log but cannot act", () => {
    expect(pages(["auditor"])).toEqual(expect.arrayContaining(["New requests", "Audit log", "Products", "Chats"]));
    expect(can(["auditor"], "draftProducts")).toBe(false);
    expect(can(["auditor"], "decideApplications")).toBe(false);
    expect(can(["auditor"], "identityDocuments")).toBe(false);
  });

  it("only admins see Staff; admins see no loans", () => {
    expect(pages(["admin"])).toEqual(expect.arrayContaining(["Staff", "Audit log", "Chats"]));
    expect(sections(["admin"])).not.toContain("Loans");
    expect(pages(["credit_manager", "product_approver"])).not.toContain("Staff");
  });

  it("product people get Settings only (plus Home), with Borrowing limits", () => {
    expect(sections(["product_manager"])).toEqual(["Home", "Settings"]);
    expect(itemsOf(["product_approver"], "Settings")).toEqual([
      ["All settings", "/settings"],
      ["Products", "/settings/products"],
      ["Borrowing limits", "/settings/limits"],
    ]);
    expect(can(["product_manager"], "approveLimitPolicies")).toBe(false);
    expect(can(["credit_manager"], "adjustLimits")).toBe(true);
    expect(can(["loan_officer"], "adjustLimits")).toBe(false);
    expect(can(["loan_officer"], "borrowerLimits")).toBe(true);
  });

  it("Chats reach every support reader, auditors included, and no product role", () => {
    for (const role of ["operations", "loan_officer", "credit_manager", "admin", "auditor"] as const) {
      expect(pages([role])).toContain("Chats");
    }
    expect(pages(["product_manager"])).not.toContain("Chats");
  });

  it("operations get every loan page, labelled in plain words", () => {
    expect(itemsOf(["operations"], "Loans")).toEqual([
      ["All loans", "/loans"],
      ["Payments", "/loans?tab=payments"],
      ["Late payers", "/loans?tab=late"],
    ]);
  });

  it("borrowers see nothing", () => {
    expect(navFor(["borrower"])).toEqual([]);
  });
});

describe("where am I", () => {
  it("Home is active only on /, a list stays active on its detail pages", () => {
    expect(isLinkActive("/", "/")).toBe(true);
    expect(isLinkActive("/", "/requests")).toBe(false);
    expect(isLinkActive("/requests", "/requests/applications/app-1")).toBe(true);
    expect(isLinkActive("/loans", "/loans-report")).toBe(false);
  });

  it("tells the Loans tabs apart by the address, and the Settings overview from its pages", () => {
    expect(isLinkActive("/loans", "/loans")).toBe(true);
    expect(isLinkActive("/loans?tab=late", "/loans")).toBe(false);
    expect(isLinkActive("/loans?tab=late", "/loans", "tab=late")).toBe(true);
    expect(isLinkActive("/loans", "/loans", "tab=late")).toBe(false);
    expect(isLinkActive("/loans", "/loans/loan-1")).toBe(true);
    expect(isLinkActive("/settings", "/settings")).toBe(true);
    expect(isLinkActive("/settings", "/settings/staff")).toBe(false);
    expect(isLinkActive("/settings/staff", "/settings/staff")).toBe(true);
  });

  it("names the page", () => {
    expect(pageTitle("/")).toBe("Home");
    expect(pageTitle("/chats/t-1")).toBe("Chats");
    expect(pageTitle("/loans", "tab=late")).toBe("Late payers");
    expect(pageTitle("/settings")).toBe("Settings");
    expect(pageTitle("/nowhere")).toBe("Console");
  });

  it("builds breadcrumbs: group, page, record", () => {
    expect(breadcrumbsFor("/")).toEqual([{ label: "Home" }]);
    expect(breadcrumbsFor("/customers")).toEqual([{ label: "Customers" }]);
    expect(breadcrumbsFor("/requests")).toEqual([{ label: "Loans" }, { label: "New requests" }]);
    expect(breadcrumbsFor("/requests/applications/app%207")).toEqual([
      { label: "Loans" },
      { label: "New requests", href: "/requests" },
      { label: "Loan applications", href: "/requests" },
      { label: "app 7" },
    ]);
    expect(breadcrumbsFor("/requests/id-checks/acc-1")).toEqual([
      { label: "Loans" },
      { label: "New requests", href: "/requests" },
      { label: "ID checks", href: "/requests?tab=id-checks" },
      { label: "acc-1" },
    ]);
    expect(breadcrumbsFor("/chats/t-1")).toEqual([{ label: "Chats", href: "/chats" }, { label: "t-1" }]);
    expect(breadcrumbsFor("/loans/l%207")).toEqual([{ label: "Loans" }, { label: "All loans", href: "/loans" }, { label: "l 7" }]);
    expect(breadcrumbsFor("/loans", "tab=payments")).toEqual([{ label: "Loans" }, { label: "Payments" }]);
    expect(breadcrumbsFor("/settings/reports")).toEqual([{ label: "Settings", href: "/settings" }, { label: "Reports" }]);
    expect(breadcrumbsFor("/settings")).toEqual([{ label: "Settings" }]);
    expect(breadcrumbsFor("/settings/products/salary-advance")).toEqual([{ label: "Settings", href: "/settings" }, { label: "Products", href: "/settings/products" }, { label: "salary-advance" }]);
    expect(breadcrumbsFor("/nowhere")).toEqual([{ label: "Console" }]);
  });
});
