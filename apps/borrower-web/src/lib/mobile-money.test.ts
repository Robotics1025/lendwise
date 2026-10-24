import { describe, expect, it } from "vitest";
import { firstName, formatUgMobile, initialsOf, mobileMoneyProvider } from "./mobile-money";

describe("mobile money display", () => {
  it("names the provider from the prefix", () => {
    expect(mobileMoneyProvider("256772123456")).toBe("MTN MoMo");
    expect(mobileMoneyProvider("256702123456")).toBe("Airtel Money");
    expect(mobileMoneyProvider("256712123456")).toBe("Mobile money");
  });

  it("groups the number for reading", () => {
    expect(formatUgMobile("256772123456")).toBe("+256 772 123 456");
    expect(formatUgMobile("12345")).toBe("12345");
  });

  it("derives a first name and initials", () => {
    expect(firstName(" Sarah  Namutebi ")).toBe("Sarah");
    expect(firstName(null)).toBe("");
    expect(initialsOf("sarah namutebi okello")).toBe("SN");
    expect(initialsOf(null)).toBe("");
  });
});
