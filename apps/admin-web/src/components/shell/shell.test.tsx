import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { comingSoon } from "@/lib/nav";
import { application, page, staffMe } from "@/test/fixtures";
import { nav, router } from "@/test/next-mocks";
import { jsonResponse, renderAs } from "@/test/render";

import { AccountMenu } from "./AccountMenu";
import { ComingSoon } from "./ComingSoon";
import { ConsoleSearch } from "./ConsoleSearch";
import { MobileNav } from "./MobileNav";
import { NavList } from "./NavList";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  nav.pathname = "/";
  router.push.mockReset();
  fetchMock = vi.fn(async () => jsonResponse(200, page([application({ id: "app-1001" })])));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("NavList", () => {
  it("groups items, marks the current page and labels phase items Soon", () => {
    nav.pathname = "/applications/app-1";
    renderAs(<NavList />, staffMe(["credit_manager"]));
    const navEl = screen.getByRole("navigation", { name: "Main" });
    expect(within(navEl).getByRole("link", { name: "Applications" })).toHaveAttribute("aria-current", "page");
    expect(within(navEl).getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    expect(within(navEl).getByRole("link", { name: /^Loans\s*Soon$/ })).toHaveAttribute("href", "/loans");
    expect(within(navEl).getByText("Origination")).toBeInTheDocument();
    expect(within(navEl).queryByRole("link", { name: "Staff" })).not.toBeInTheDocument();
  });

  it("shows Staff to admins", () => {
    renderAs(<NavList />, staffMe(["admin"]));
    expect(screen.getByRole("link", { name: "Staff" })).toHaveAttribute("href", "/staff");
    expect(screen.queryByRole("link", { name: "Applications" })).not.toBeInTheDocument();
  });
});

describe("MobileNav", () => {
  it("opens a focus-trapped drawer and closes with Escape", async () => {
    const user = userEvent.setup();
    renderAs(<MobileNav />);
    const opener = screen.getByRole("button", { name: "Open menu" });
    await user.click(opener);
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    expect(within(drawer).getByRole("link", { name: "Applications" })).toBeInTheDocument();
    expect(within(drawer).getByRole("button", { name: /log out/i })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

describe("ConsoleSearch", () => {
  it("loads the open queue on focus and opens an application with the keyboard", async () => {
    const user = userEvent.setup();
    renderAs(<ConsoleSearch />);
    const box = screen.getByRole("combobox");
    await user.click(box);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/api/applications?status=submitted%2Cin_review"), expect.anything()));
    await user.type(box, "1001");
    expect(await screen.findByRole("option", { name: /app-1001/ })).toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(router.push).toHaveBeenCalledWith("/applications/app-1001");
  });

  it("only searches pages for roles without application access", async () => {
    const user = userEvent.setup();
    renderAs(<ConsoleSearch />, staffMe(["product_manager"]));
    await user.type(screen.getByRole("combobox"), "prod");
    expect(screen.getByRole("option", { name: /Products/ })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AccountMenu", () => {
  it("shows the name and staff roles", () => {
    renderAs(<AccountMenu />, staffMe(["loan_officer", "auditor"]));
    expect(screen.getByText("Ann Mukasa")).toBeInTheDocument();
    expect(screen.getByText("Loan officer")).toBeInTheDocument();
    expect(screen.getByText("Auditor")).toBeInTheDocument();
  });
});

describe("ComingSoon", () => {
  it("says which phase", () => {
    renderAs(<ComingSoon item={comingSoon("/audit-log")} />);
    expect(screen.getByRole("heading", { name: "Audit log" })).toBeInTheDocument();
    expect(screen.getByText("Coming in phase 3")).toBeInTheDocument();
  });
});
