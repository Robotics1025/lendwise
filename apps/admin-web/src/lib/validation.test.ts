import { describe, expect, it } from "vitest";

import { confirmError, emailError, fullNameError, normaliseEmail, passwordError, safeNext } from "./validation";

describe("safeNext", () => {
  it("keeps same-site relative paths", () => {
    expect(safeNext("/applications?view=mine")).toBe("/applications?view=mine");
    expect(safeNext("/id-checks/acc-1")).toBe("/id-checks/acc-1");
  });
  it("refuses absolute, protocol-relative and backslash URLs", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", null, undefined]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
  it("never returns to the sign-in or set-password pages", () => {
    expect(safeNext("/signin")).toBe("/");
    expect(safeNext("/signin?next=/x")).toBe("/");
    expect(safeNext("/set-password?token=abc")).toBe("/");
    expect(safeNext("/signing-off")).toBe("/signing-off");
  });
});

describe("field checks", () => {
  it("email", () => {
    expect(emailError("")).toMatch(/enter/i);
    expect(emailError("nope")).toMatch(/valid/i);
    expect(emailError(" a@b.ug ")).toBeNull();
    expect(normaliseEmail(" Ann@LendWise.UG ")).toBe("ann@lendwise.ug");
  });
  it("password 10-128 and confirmation", () => {
    expect(passwordError("short")).toMatch(/at least 10/);
    expect(passwordError("x".repeat(129))).toMatch(/128/);
    expect(passwordError("long-enough-1")).toBeNull();
    expect(confirmError("abcdefghij", "abcdefghik")).toMatch(/match/);
    expect(confirmError("abcdefghij", "abcdefghij")).toBeNull();
  });
  it("full name 2-100", () => {
    expect(fullNameError(" a ")).not.toBeNull();
    expect(fullNameError("Ann Mukasa")).toBeNull();
  });
});
