import type { Role } from "@lendwise/api-types";
import { describe, expect, it } from "vitest";

import { breadcrumbsFor, isLinkActive, linksFor, NAV, navFor, pageTitle } from "./nav";
import { can } from "./roles";

const sections = (roles: readonly Role[]) => navFor(roles).map((s) => s.label);
const pages = (roles: readonly Role[]) => linksFor(roles).map((l) => l.label);
const itemsOf = (roles: readonly Role[], section: string) =>
  navFor(roles)
    .find((s) => s.label === section)
    ?.items?.map((i) => [i.label, i.href]);

describe("the five-item menu", () => {
  it("has exactly Home, Loans, Customers, Chats and Settings in that order", () => {
    expect(NAV.map((s) => s.label)).toEqual(["Home", "Loans", "Customers", "Chats", "Settings"]);
  });

  it("admins get every page", () => {
    expect(linksFor(["admin"]).map((l) => [l.label, l.href])).toEqual([
      ["Home", "/"],
      ["All loans", "/loans"],
      ["New requests", "/requests"],
      ["Customers", "/customers"],
      ["Chats", "/chats"],
      ["All settings", "/settings"],
      ["Levels", "/settings/limits"],
      ["Staff", "/settings/staff"],
      ["Audit log", "/settings/audit-log"],
      ["Reports", "/settings/reports"],
    ]);
    for (const area of ["decideApplications", "decideIdentity", "identityDocuments", "draftLimitPolicies", "approveLimitPolicies", "adjustLimits", "staff"] as const) {
      expect(can(["admin"], area)).toBe(true);
    }
  });

  it("auditors see every page except Staff, and cannot act", () => {
    expect(sections(["auditor"])).toEqual(["Home", "Loans", "Customers", "Chats", "Settings"]);
    expect(pages(["auditor"])).toEqual(expect.arrayContaining(["New requests", "All loans", "Audit log", "Levels", "Chats", "Reports"]));
    expect(pages(["auditor"])).not.toContain("Staff");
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
    expect(pageTitle("/")).toBe("Home");
    expect(pageTitle("/chats/t-1")).toBe("Chats");
    expect(pageTitle("/loans", "status=overdue")).toBe("All loans");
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
    expect(breadcrumbsFor("/settings/reports")).toEqual([{ label: "Settings", href: "/settings" }, { label: "Reports" }]);
    expect(breadcrumbsFor("/settings")).toEqual([{ label: "Settings" }]);
    expect(breadcrumbsFor("/settings/limits")).toEqual([{ label: "Settings", href: "/settings" }, { label: "Levels" }]);
    expect(breadcrumbsFor("/nowhere")).toEqual([{ label: "Console" }]);
  });
});
