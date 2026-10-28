import { describe, expect, it } from "vitest";

import { application } from "@/test/fixtures";

import { search } from "./search";

describe("console search", () => {
  const apps = [application({ id: "app-1001" }), application({ id: "app-2002", amount: "2500000" })];
  it("finds pages the role can open", () => {
    expect(search("prod", ["product_manager"], [], false).map((r) => r.title)).toEqual(["Products"]);
    expect(search("staff", ["loan_officer"], [], true).filter((r) => r.group === "Pages")).toEqual([]);
  });
  it("matches loaded applications by id with formatted money", () => {
    const r = search("2002", ["loan_officer"], apps, true);
    expect(r[0]).toMatchObject({ group: "Applications", title: "app-2002", href: "/applications/app-2002" });
    expect(r[0].detail).toContain("UGX 2,500,000");
  });
  it("always offers to open an id-shaped query directly", () => {
    const r = search("app-9999", ["credit_manager"], apps, true);
    expect(r.at(-1)).toMatchObject({ href: "/applications/app-9999" });
  });
  it("never offers applications to roles without access", () => {
    expect(search("app-1001", ["product_manager"], apps, false)).toEqual([]);
  });
});
