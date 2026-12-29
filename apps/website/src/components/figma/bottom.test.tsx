import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { BRAND } from "@/content/brand";
import { FAQ } from "@/content/faq";
import { LEGAL } from "@/content/legal";
import { LOAN_TYPES } from "@/content/loan-types";

import { AboutContact, buildContactMailto, isUgandanPhone } from "./AboutContact";
import { ALL_FAQ_ITEMS, FEATURED_FAQ_ITEMS, FaqSection } from "./FaqSection";
import { FigmaSiteFooter } from "./SiteFooter";

const answers = new Map(FAQ.flatMap((g) => g.items).map((i) => [i.q, i.a]));

describe("FaqSection", () => {
  it("shows five featured questions, all taken verbatim from content/faq.ts", () => {
    render(<FaqSection />);
    expect(FEATURED_FAQ_ITEMS).toHaveLength(5);
    for (const item of FEATURED_FAQ_ITEMS) expect(answers.get(item.q)).toBe(item.a);
    expect(screen.getAllByRole("button", { expanded: false })).toHaveLength(5);
  });

  it("toggles an answer with click and keyboard, keeping aria-expanded in sync", async () => {
    const user = userEvent.setup();
    render(<FaqSection />);
    const first = FEATURED_FAQ_ITEMS[0]!;
    const button = screen.getByRole("button", { name: first.q });
    const panel = document.getElementById(button.getAttribute("aria-controls")!)!;
    expect(panel).not.toBeVisible();

    await user.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: first.q })).toHaveTextContent(first.a);

    button.focus();
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "false");
    await user.keyboard(" ");
    expect(button).toHaveAttribute("aria-expanded", "true");
  });

  it("can show every question and fixes the help text typo", () => {
    render(<FaqSection items={ALL_FAQ_ITEMS} />);
    expect(screen.getAllByRole("button", { expanded: false })).toHaveLength(ALL_FAQ_ITEMS.length);
    expect(screen.getByText(/please feel free to/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/fool free|TrendWise/);
    expect(screen.getByRole("link", { name: "contact us" })).toHaveAttribute("href", "#contact");
  });
});

describe("AboutContact", () => {
  it("validates with labelled, accessible errors and focuses the first problem", async () => {
    const user = userEvent.setup();
    const onSubmitMailto = vi.fn();
    render(<AboutContact onSubmitMailto={onSubmitMailto} />);
    await user.click(screen.getByRole("button", { name: "Send" }));

    const name = screen.getByLabelText("Your name");
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Enter your name.");
    expect(screen.getByLabelText("Phone number")).toHaveAccessibleDescription("Enter your phone number.");
    expect(screen.getByLabelText("Email address")).toHaveAccessibleDescription("Enter your email address.");
    expect(onSubmitMailto).not.toHaveBeenCalled();
  });

  it("opens a prefilled mailto when the form is valid", async () => {
    const user = userEvent.setup();
    const onSubmitMailto = vi.fn();
    render(<AboutContact onSubmitMailto={onSubmitMailto} />);
    await user.type(screen.getByLabelText("Your name"), "Amina N");
    await user.type(screen.getByLabelText("Phone number"), "0772 123 456");
    await user.type(screen.getByLabelText("Email address"), "amina@example.com");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(onSubmitMailto).toHaveBeenCalledOnce();
    const href = onSubmitMailto.mock.calls[0]![0] as string;
    expect(href.startsWith(`mailto:${LEGAL.email}?subject=`)).toBe(true);
    expect(decodeURIComponent(href)).toContain("Phone: 0772 123 456");
    expect(screen.getByRole("status")).toHaveTextContent(/email app should open/);
  });

  it("accepts Ugandan phone formats only", () => {
    expect(isUgandanPhone("+256 772 123456")).toBe(true);
    expect(isUgandanPhone("0701-234-567")).toBe(true);
    expect(isUgandanPhone("12345")).toBe(false);
    expect(isUgandanPhone("07721234ab")).toBe(false);
    expect(buildContactMailto({ name: "A", phone: "1", email: "e" }, "x@y.ug")).toMatch(/^mailto:x@y\.ug\?/);
  });

  it("uses the brand name and honest money-lender copy", () => {
    render(<AboutContact />);
    expect(screen.getByText(new RegExp(`${BRAND.name} is a licensed Ugandan money lender, not a bank`))).toBeInTheDocument();
  });
});

describe("FigmaSiteFooter", () => {
  it("lists services from loan-types and contact values from legal", () => {
    render(<FigmaSiteFooter />);
    const services = screen.getByRole("region", { name: "OUR SERVICES" });
    expect(within(services).getAllByRole("link").map((a) => a.textContent)).toEqual(LOAN_TYPES.map((t) => t.title));
    const contact = screen.getByRole("region", { name: "CONTACT US" });
    expect(within(contact).getByText(LEGAL.address, { selector: "address" })).toBeInTheDocument();
    expect(contact.querySelector('[data-legal="phone"]')).toHaveTextContent(LEGAL.phone);
    expect(contact.querySelector('[data-legal="email"]')).toHaveTextContent(LEGAL.email);
    expect(screen.getByText(BRAND.name)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/TrendWise|\+91|gmail/);
  });

  it("links to public legal pages and routes service links to the home page anchor", () => {
    render(<FigmaSiteFooter />);
    const services = screen.getByRole("region", { name: "OUR SERVICES" });
    for (const link of within(services).getAllByRole("link")) {
      expect(link).toHaveAttribute("href", "/#loans");
    }
    const legalNav = screen.getByRole("navigation", { name: "Legal" });
    expect(within(legalNav).getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/privacy");
    expect(within(legalNav).getByRole("link", { name: "Terms & Conditions" })).toHaveAttribute("href", "/terms");
    expect(within(legalNav).getByRole("link", { name: "Delete Account" })).toHaveAttribute("href", "/delete-account");
  });
});
