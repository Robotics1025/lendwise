import { describe, expect, it } from "vitest";
import { application } from "@/test/fixtures";
import { applicationResults, search } from "./search";

describe("portal search", () => {
  it("finds pages and help topics by any word", () => {
    expect(search("repay").map((r) => r.title)).toEqual(
      expect.arrayContaining(["Repayments", "Can I repay early?"]),
    );
    expect(search("complain")[0]).toMatchObject({ title: "How to complain", href: "/help#complain" });
  });

  it("finds the borrower's applications by amount or status", () => {
    const apps = applicationResults([application("approved", { id: "a1", amount: "1000000" })]);
    expect(search("1,000,000", apps)[0]).toMatchObject({ href: "/applications/a1", group: "Your applications" });
    expect(search("offer ready", apps)[0]?.href).toBe("/applications/a1");
  });

  it("returns nothing for an empty or unmatched query", () => {
    expect(search("   ")).toEqual([]);
    expect(search("zzzz")).toEqual([]);
  });
});
