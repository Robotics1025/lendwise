import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import DeleteAccountPage from "@/app/delete-account/page";
import PrivacyPolicyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import { BRAND } from "@/content/brand";
import { LEGAL } from "@/content/legal";

describe("PrivacyPolicyPage", () => {
  it("renders key Uganda DPPA 2019, Google Play, processor, and contact disclosures", () => {
    render(<PrivacyPolicyPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy Policy & Data Protection Notice" }),
    ).toBeInTheDocument();

    const text = document.body.textContent ?? "";
    expect(text).toContain(BRAND.name);
    expect(text).toContain(LEGAL.entityName);
    expect(text).toContain(LEGAL.address);
    expect(text).toContain(LEGAL.phone);
    expect(text).toContain(LEGAL.email);
    expect(text).toContain("dpo@goodisonparkservices.com");
    expect(text).toContain("Data Protection and Privacy Act, 2019");
    expect(text).toMatch(/never accesses, reads, or uploads your phone's contacts list, SMS messages, call logs/i);
    expect(text).toMatch(/Pending final legal counsel review/i);

    for (const processor of [
      "Firebase",
      "Africa's Talking",
      "ioTec",
      "Flutterwave",
      "Credit reference bureaus",
    ]) {
      expect(text).toContain(processor);
    }

    expect(text).toContain("30 days");
    expect(text).toContain("90 days");
    expect(text).toContain("7 years");
    expect(text).toContain("www.pdpo.go.ug");

    const deleteLinks = screen.getAllByRole("link", { name: /Delete Account|Account & Data Deletion/i });
    expect(deleteLinks.some((link) => link.getAttribute("href") === "/delete-account")).toBe(true);
    const relatedNav = screen.getByRole("navigation", { name: "Related legal documents" });
    expect(within(relatedNav).getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("aria-current", "page");
    expect(within(relatedNav).getByRole("link", { name: "Terms & Conditions" })).toHaveAttribute("href", "/terms");
    expect(within(relatedNav).getByRole("link", { name: "Delete Account" })).toHaveAttribute("href", "/delete-account");
  });
});

describe("TermsPage", () => {
  it("renders eligibility, cost disclosure, repayment rules, UMRA escalation, and legal links", () => {
    render(<TermsPage />);

    expect(screen.getByRole("heading", { level: 1, name: "Terms & Conditions" })).toBeInTheDocument();

    const text = document.body.textContent ?? "";
    expect(text).toContain(BRAND.name);
    expect(text).toContain(LEGAL.entityName);
    expect(text).toContain(LEGAL.address);
    expect(text).toContain(LEGAL.phone);
    expect(text).toContain(LEGAL.email);
    expect(text).toContain("18 years or older");
    expect(text).toContain("National Identification Number (NIN)");
    expect(text).toContain("total cost of credit");
    expect(text).toContain("No hidden charges");
    expect(text).toMatch(/without penalty/i);
    expect(text).toMatch(/never compounded/i);
    expect(text).toContain("0800 111 449");
    expect(text).toContain("complaints@umra.go.ug");
    expect(text).toMatch(/Pending final legal counsel review/i);

    expect(screen.getByRole("link", { name: "0800 111 449" })).toHaveAttribute("href", "tel:0800111449");
    expect(screen.getByRole("link", { name: "complaints@umra.go.ug" })).toHaveAttribute(
      "href",
      "mailto:complaints@umra.go.ug",
    );

    const relatedNav = screen.getByRole("navigation", { name: "Related legal documents" });
    expect(within(relatedNav).getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(within(relatedNav).getByRole("link", { name: "Terms & Conditions" })).toHaveAttribute("aria-current", "page");
    expect(within(relatedNav).getByRole("link", { name: "Delete Account" })).toHaveAttribute("href", "/delete-account");
  });
});

describe("DeleteAccountPage", () => {
  it("renders in-app and email deletion instructions, retention table, and 30-day timeline", () => {
    render(<DeleteAccountPage />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Delete your account & personal data" }),
    ).toBeInTheDocument();

    const text = document.body.textContent ?? "";
    expect(text).toContain(BRAND.name);
    expect(text).toContain(LEGAL.entityName);
    expect(text).toContain("Account → Settings → Delete my account");
    expect(text).toContain(LEGAL.email);
    expect(text).toContain("dpo@goodisonparkservices.com");
    expect(text).toContain("30 days");
    expect(text).toContain("90 days");
    expect(text).toContain("7 years");
    expect(text).toContain("2 years");
    expect(text).toMatch(/Never email your app PIN or mobile money PIN/i);
    expect(text).toMatch(/Pending final legal counsel review/i);

    const supportMailto = screen.getByRole("link", { name: `Email ${LEGAL.email}` });
    expect(supportMailto.getAttribute("href")).toMatch(new RegExp(`^mailto:${LEGAL.email.replace(/\./g, "\\.")}\\?`));
    const dpoMailto = screen.getByRole("link", { name: "Email dpo@goodisonparkservices.com" });
    expect(dpoMailto.getAttribute("href")).toMatch(/^mailto:dpo@goodisonparkservices\.com\?/);

    const relatedNav = screen.getByRole("navigation", { name: "Related legal documents" });
    expect(within(relatedNav).getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(within(relatedNav).getByRole("link", { name: "Terms & Conditions" })).toHaveAttribute("href", "/terms");
    expect(within(relatedNav).getByRole("link", { name: "Delete Account" })).toHaveAttribute("aria-current", "page");
  });
});
