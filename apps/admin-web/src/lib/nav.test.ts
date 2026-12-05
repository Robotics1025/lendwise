import type { Role } from "@lendwise/api-types";
import { describe, expect, it } from "vitest";

import { breadcrumbsFor, isLinkActive, linksFor, NAV, navFor, pageTitle } from "./nav";
import { can } from "./roles";

const sections = (roles: readonly Role[]) => navFor(roles).map((s) => s.label);
const pages = (roles: readonly Role[]) => linksFor(roles).map((l) => l.label);

describe("the menu", () => {
  it("has Overview, Loans, Customers, Lending rules, Support and Settings in that order", () => {
    expect(NAV.map((s) => s.label)).toEqual(["Overview", "Loans", "Customers", "Lending rules", "Support", "Settings"]);
  });

  it("admins get every page", () => {
    expect(linksFor(["admin"]).map((l) => [l.label, l.href])).toEqual([
      ["Overview", "/"],
      ["Applications", "/requests"],
      ["All loans", "/loans"],
      ["Overdue loans", "/loans?status=overdue"],
      ["Payments", "/loans?tab=payments"],
      ["All customers", "/customers"],
      ["Identity verification", "/requests?tab=id-checks"],
      ["Borrowing levels", "/settings/limits"],
      ["Loan terms", "/lending/terms"],
      ["Support", "/chats"],
      ["All settings", "/settings"],
      ["Team management", "/settings/staff"],
      ["Activity history", "/settings/audit-log"],
      ["Reports", "/settings/reports"],
    ]);
    for (const area of ["decideApplications", "decideIdentity", "identityDocuments", "draftLimitPolicies", "approveLimitPolicies", "adjustLimits", "staff"] as const) {
      expect(can(["admin"], area)).toBe(true);
    }
  });

  it("auditors see every page except Team management, and cannot act", () => {
    expect(sections(["auditor"])).toEqual(["Overview", "Loans", "Customers", "Lending rules", "Support", "Settings"]);
    expect(pages(["auditor"])).toEqual(expect.arrayContaining(["Applications", "All loans", "Activity history", "Borrowing levels", "Support", "Reports"]));
    expect(pages(["auditor"])).not.toContain("Team management");
    for (const area of ["decideApplications", "decideIdentity", "identityDocuments", "draftLimitPolicies", "approveLimitPolicies", "adjustLimits", "staff"] as const) {
      expect(can(["auditor"], area)).toBe(false);
    }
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

  it("tells the Settings overview from its pages", () => {
    expect(isLinkActive("/loans", "/loans")).toBe(true);
    expect(isLinkActive("/loans", "/loans/loan-1")).toBe(true);
    expect(isLinkActive("/settings", "/settings")).toBe(true);
    expect(isLinkActive("/settings", "/settings/staff")).toBe(false);
    expect(isLinkActive("/settings/staff", "/settings/staff")).toBe(true);
  });

  it("names the page", () => {
    expect(pageTitle("/")).toBe("Overview");
    expect(pageTitle("/chats/t-1")).toBe("Support");
    expect(pageTitle("/loans", "status=overdue")).toBe("Overdue loans");
    expect(pageTitle("/settings")).toBe("Settings");
    expect(pageTitle("/nowhere")).toBe("Console");
  });

  it("builds breadcrumbs: group, page, record", () => {
    expect(breadcrumbsFor("/")).toEqual([{ label: "Overview" }]);
    expect(breadcrumbsFor("/requests")).toEqual([{ label: "Loans" }, { label: "Applications" }]);
    expect(breadcrumbsFor("/requests/applications/app%207")).toEqual([{ label: "Loans" }, { label: "Applications", href: "/requests" }, { label: "app 7" }]);
    expect(breadcrumbsFor("/requests/id-checks/acc-1")).toEqual([{ label: "Customers" }, { label: "Identity verification", href: "/requests?tab=id-checks" }, { label: "acc-1" }]);
    expect(breadcrumbsFor("/chats/t-1")).toEqual([{ label: "Support", href: "/chats" }, { label: "t-1" }]);
    expect(breadcrumbsFor("/loans/l%207")).toEqual([{ label: "Loans" }, { label: "All loans", href: "/loans" }, { label: "l 7" }]);
    expect(breadcrumbsFor("/settings/reports")).toEqual([{ label: "Settings", href: "/settings" }, { label: "Reports" }]);
    expect(breadcrumbsFor("/settings")).toEqual([{ label: "Settings" }]);
    expect(breadcrumbsFor("/settings/limits")).toEqual([{ label: "Lending rules" }, { label: "Borrowing levels" }]);
    expect(breadcrumbsFor("/nowhere")).toEqual([{ label: "Console" }]);
  });
});
