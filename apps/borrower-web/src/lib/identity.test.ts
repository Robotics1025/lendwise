import { describe, expect, it } from "vitest";

import {
  canApply,
  cardNumberError,
  describeMissing,
  formatDateOfBirth,
  groupNin,
  kampalaToday,
  ninError,
  normaliseCardNumber,
  normaliseNin,
  parseDateOfBirth,
} from "./identity";

// 25 Oct 2026, 02:00 in Kampala (still 24 Oct in UTC).
const NOW = new Date("2026-10-24T23:00:00Z");

describe("NIN", () => {
  it("upper-cases and strips separators, keeping 14 characters", () => {
    expect(normaliseNin(" cm90-0123 4567ab ")).toBe("CM9001234567AB");
    expect(normaliseNin("CM9001234567ABXYZ")).toBe("CM9001234567AB");
  });

  it("groups for reading", () => {
    expect(groupNin("CM9001234567AB")).toBe("CM90 0123 4567 AB");
    expect(groupNin("cf12")).toBe("CF12");
  });

  it("accepts CM/CF followed by 12 letters or digits", () => {
    expect(ninError("CM9001234567AB")).toBeNull();
    expect(ninError("cf 9001 2345 67ab")).toBeNull();
  });

  it.each([
    ["", "Enter your NIN."],
    ["CM900123", "14 letters and numbers"],
    ["CX9001234567AB", "starts with CM or CF"],
    ["AM9001234567AB", "starts with CM or CF"],
  ])("rejects %j", (raw, message) => {
    expect(ninError(raw)).toContain(message);
  });
});

describe("card number", () => {
  it("keeps only digits", () => {
    expect(normaliseCardNumber("012 345 678")).toBe("012345678");
  });
  it("needs exactly 9 digits", () => {
    expect(cardNumberError("012345678")).toBeNull();
    expect(cardNumberError("")).toBe("Enter your ID card number.");
    expect(cardNumberError("01234567")).toBe("The card number has 9 digits.");
  });
});

describe("date of birth", () => {
  const dob = (day: string, month: string, year: string) => parseDateOfBirth({ day, month, year }, NOW);

  it("returns an ISO date", () => {
    expect(dob("12", "3", "1994")).toEqual({ ok: true, iso: "1994-03-12" });
  });

  it("uses today's date in Kampala", () => {
    expect(kampalaToday(NOW)).toBe("2026-10-25");
    // 18th birthday is "today" in Kampala, though not yet in UTC.
    expect(dob("25", "10", "2008")).toEqual({ ok: true, iso: "2008-10-25" });
    expect(dob("26", "10", "2008")).toMatchObject({ ok: false, field: "year" });
  });

  it("allows up to 75 years old", () => {
    expect(dob("25", "10", "1951")).toMatchObject({ ok: true });
    expect(dob("24", "10", "1950")).toMatchObject({ ok: false, error: expect.stringContaining("18 to 75") });
  });

  it.each([
    ["", "", "", "day", "Enter your date of birth."],
    ["32", "1", "1990", "day", "1 to 31"],
    ["1", "13", "1990", "month", "1 to 12"],
    ["1", "1", "90", "year", "4 digits"],
    ["31", "2", "1990", "day", "doesn't exist"],
    ["1", "1", "2030", "year", "future"],
  ])("rejects %s/%s/%s on the %s box", (day, month, year, field, message) => {
    const result = dob(day, month, year);
    expect(result).toMatchObject({ ok: false, field });
    expect(result.ok ? "" : result.error).toContain(message);
  });

  it("formats for display", () => {
    expect(formatDateOfBirth("1994-03-12")).toBe("12 March 1994");
  });
});

describe("identity gates", () => {
  it("lets borrowers apply once identity is submitted", () => {
    expect(canApply("pending")).toBe(true);
    expect(canApply("verified")).toBe(true);
    for (const s of ["not_started", "in_progress", "rejected", undefined] as const) expect(canApply(s)).toBe(false);
  });

  it("describes what is missing", () => {
    expect(describeMissing(["id_back"])).toBe("a photo of the back of your ID");
    expect(describeMissing(["id_front", "id_back", "selfie"])).toBe(
      "a photo of the front of your ID, a photo of the back of your ID and a selfie",
    );
  });
});
