import { describe, expect, it } from "vitest";

import { isDueToday, isOpen, slaState } from "./sla";

const now = new Date("2026-10-28T09:00:00Z"); // 12:00 EAT

describe("slaState", () => {
  it("is neutral with more than 4 hours left", () => {
    expect(slaState("2026-10-28T19:00:00Z", now)).toEqual({ tone: "neutral", label: "Due in 10h" });
    expect(slaState("2026-10-31T09:00:00Z", now)).toEqual({ tone: "neutral", label: "Due in 3d" });
  });
  it("warns at 4 hours or less", () => {
    expect(slaState("2026-10-28T12:30:00Z", now)).toEqual({ tone: "warning", label: "Due in 3h" });
    expect(slaState("2026-10-28T13:00:00Z", now)).toEqual({ tone: "warning", label: "Due in 4h" });
    expect(slaState("2026-10-28T09:20:00Z", now)).toEqual({ tone: "warning", label: "Due in <1h" });
  });
  it("is danger once overdue", () => {
    expect(slaState("2026-10-28T07:00:00Z", now)).toEqual({ tone: "danger", label: "Overdue 2h" });
    expect(slaState("2026-10-28T08:50:00Z", now)).toEqual({ tone: "danger", label: "Overdue <1h" });
  });
  it("ignores garbage", () => {
    expect(slaState("not a date", now)).toBeNull();
  });
});

describe("isDueToday (Kampala calendar)", () => {
  it("uses EAT, not UTC", () => {
    expect(isDueToday("2026-10-28T20:59:00Z", now)).toBe(true); // 23:59 EAT
    expect(isDueToday("2026-10-28T21:00:00Z", now)).toBe(false); // 00:00 EAT next day
  });
  it("open statuses", () => {
    expect(isOpen("submitted") && isOpen("in_review")).toBe(true);
    expect(isOpen("approved")).toBe(false);
  });
});
