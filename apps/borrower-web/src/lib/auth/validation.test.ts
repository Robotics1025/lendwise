import { describe, expect, it } from "vitest";

import {
  confirmError,
  emailError,
  fullNameError,
  normaliseEmail,
  normaliseUgMobile,
  passwordError,
  safeNext,
} from "./validation";

describe("email", () => {
  it("normalises case and whitespace", () => {
    expect(normaliseEmail("  Jane.Doe@Example.COM ")).toBe("jane.doe@example.com");
  });

  it.each([
    ["", "Enter your email address."],
    ["   ", "Enter your email address."],
    ["jane", "Enter a valid email address, like name@example.com."],
    ["jane@", "Enter a valid email address, like name@example.com."],
    ["jane@example", "Enter a valid email address, like name@example.com."],
    ["ja ne@example.com", "Enter a valid email address, like name@example.com."],
  ])("rejects %j", (value, message) => {
    expect(emailError(value)).toBe(message);
  });

  it("accepts a normal address", () => {
    expect(emailError("jane@example.co.ug")).toBeNull();
  });
});

describe("password", () => {
  it("needs 10 to 128 characters", () => {
    expect(passwordError("")).toBe("Enter a password.");
    expect(passwordError("123456789")).toBe("Use at least 10 characters.");
    expect(passwordError("1234567890")).toBeNull();
    expect(passwordError("x".repeat(128))).toBeNull();
    expect(passwordError("x".repeat(129))).toBe("Use 128 characters or fewer.");
  });

  it("confirmation must match", () => {
    expect(confirmError("abcdefghij", "")).toBe("Type your password again.");
    expect(confirmError("abcdefghij", "abcdefghiJ")).toBe("The passwords don't match.");
    expect(confirmError("abcdefghij", "abcdefghij")).toBeNull();
  });
});

describe("onboarding fields", () => {
  it.each([
    ["0772123456", "256772123456"],
    ["0752 123 456", "256752123456"],
    ["+256 772 123456", "256772123456"],
    ["256772123456", "256772123456"],
    ["772123456", "256772123456"],
  ])("normalises Ugandan mobile %j", (raw, expected) => {
    expect(normaliseUgMobile(raw)).toBe(expected);
  });

  it.each(["", "0412123456", "07721234", "077212345678", "+254712345678", "07a2123456"])(
    "rejects %j as a mobile money number",
    (raw) => {
      expect(normaliseUgMobile(raw)).toBeNull();
    },
  );

  it("full name needs 2 to 100 characters", () => {
    expect(fullNameError(" ")).toBe("Enter your full name.");
    expect(fullNameError("A")).toBe("Enter your full name as it appears on your national ID.");
    expect(fullNameError("Sarah Namutebi")).toBeNull();
    expect(fullNameError("x".repeat(101))).toBe("Use 100 characters or fewer.");
  });
});

describe("safeNext (open-redirect guard)", () => {
  it.each([
    ["/apply", "/apply"],
    ["/applications/abc?tab=1", "/applications/abc?tab=1"],
    [null, "/"],
    ["", "/"],
    ["https://evil.example/phish", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["javascript:alert(1)", "/"],
    ["apply", "/"],
    ["/signin", "/"],
    ["/signup/check-email", "/"],
  ])("%j → %j", (next, expected) => {
    expect(safeNext(next)).toBe(expected);
  });
});
