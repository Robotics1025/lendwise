import { describe, expect, it } from "vitest";

import { ageOn, reasonLabel, REJECT_CODES } from "./identity";

describe("ageOn (Kampala calendar)", () => {
  const now = new Date("2026-10-28T09:00:00Z");
  it("counts whole years", () => {
    expect(ageOn("1994-03-12", now)).toBe(32);
    expect(ageOn("1994-10-28", now)).toBe(32); // birthday today
    expect(ageOn("1994-10-29", now)).toBe(31); // tomorrow
  });
  it("uses the EAT date late at night UTC", () => {
    // 22:30 UTC on the 27th is already the 28th in Kampala.
    expect(ageOn("2008-10-28", new Date("2026-10-27T22:30:00Z"))).toBe(18);
  });
  it("is null for missing or malformed dates", () => {
    expect(ageOn(null, now)).toBeNull();
    expect(ageOn("12/03/1994", now)).toBeNull();
  });
});

describe("contract reject codes", () => {
  it("match docs/api/mvp-contract.md", () => {
    expect(REJECT_CODES.map((c) => c.code)).toEqual(["ID_UNREADABLE", "ID_DETAILS_MISMATCH", "NAME_MISMATCH", "SELFIE_MISMATCH", "ID_EXPIRED_OR_INVALID"]);
    expect(reasonLabel("ID_OK")).toBe("Identity confirmed");
  });
});
