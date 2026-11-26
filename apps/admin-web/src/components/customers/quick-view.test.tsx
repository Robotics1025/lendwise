import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { staffMe } from "@/test/fixtures";
import { jsonResponse, renderAs } from "@/test/render";
import { customer, customerSummary } from "@/test/servicing-fixtures";

import { ContactActions, dialable } from "./ContactActions";
import { CustomerList } from "./CustomerList";

afterEach(() => vi.unstubAllGlobals());

describe("ContactActions", () => {
  it("dials only full numbers, never masked ones", () => {
    expect(dialable("+256 772 123 456")).toBe("+256772123456");
    expect(dialable("**********321")).toBeNull();
    expect(dialable(null)).toBeNull();
  });

  it("opens the phone with tel: and sms: links, with the message filled in", () => {
    renderAs(<ContactActions name="Sarah" phone="+256772123456" message="Hi Sarah" />, staffMe(["operations"]));
    expect(screen.getByRole("link", { name: "Call Sarah" })).toHaveAttribute("href", "tel:+256772123456");
    expect(screen.getByRole("link", { name: "Send an SMS to Sarah" })).toHaveAttribute("href", "sms:+256772123456?body=Hi%20Sarah");
  });

  it("shows nothing for a masked number", () => {
    const { container } = renderAs(<ContactActions name="Sarah" phone="*******456" />, staffMe(["loan_officer"]));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("Customer quick view", () => {
  it("opens from the eye button and links to the full profile", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = new URL(String(input), "http://localhost");
        if (url.pathname.endsWith("/acc-sarah")) return jsonResponse(200, customer());
        if (url.pathname.includes("portfolio")) return jsonResponse(404, {});
        return jsonResponse(200, { items: [customerSummary()], next_cursor: null });
      }),
    );
    renderAs(<CustomerList />, staffMe(["loan_officer"]));
    await user.click(await screen.findByRole("button", { name: /Quick view of Sarah Namutebi/ }));
    const panel = await screen.findByRole("dialog");
    expect(await within(panel).findByText(/Joined/)).toBeInTheDocument();
    expect(within(panel).getByRole("link", { name: /Open full profile/ })).toHaveAttribute("href", "/customers/acc-sarah");
  });
});
