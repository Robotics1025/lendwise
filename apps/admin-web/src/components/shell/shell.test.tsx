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
import { NavCountsProvider } from "./NavCounts";
import { NavList } from "./NavList";
import { Notifications } from "./Notifications";
import { Sidebar } from "./Sidebar";
import { ThemeSwitch } from "./ThemeSwitch";
import { TopBar } from "./TopBar";

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  nav.pathname = "/";
  nav.search = "";
  router.push.mockReset();
  fetchMock = vi.fn(async () => jsonResponse(200, page([application({ id: "app-1001" })])));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("NavList", () => {
  it("is role-aware, with accordion submenus and phase items marked Soon", async () => {
    const user = userEvent.setup();
    nav.pathname = "/applications";
    nav.search = "view=mine";
    renderAs(<NavList />, staffMe(["credit_manager"]));
    const navEl = screen.getByRole("navigation", { name: "Main" });
    const apps = within(navEl).getByRole("button", { name: /^Applications/ });
    expect(apps).toHaveAttribute("aria-expanded", "true");
    expect(within(navEl).getByRole("link", { name: "My queue" })).toHaveAttribute("aria-current", "page");
    expect(within(navEl).getByRole("link", { name: "All open" })).not.toHaveAttribute("aria-current");
    const ids = within(navEl).getByRole("button", { name: /^ID checks/ });
    expect(ids).toHaveAttribute("aria-expanded", "false");
    await user.click(ids);
    expect(within(navEl).getByRole("link", { name: "Pending" })).toHaveAttribute("href", "/id-checks?status=pending");
    expect(within(navEl).getByRole("link", { name: /^Loans\s*Soon$/ })).toHaveAttribute("href", "/loans");
    expect(within(navEl).queryByRole("link", { name: "Staff" })).not.toBeInTheDocument();
  });

  it("a detail page puts the active block on its parent", () => {
    nav.pathname = "/applications/app-1";
    nav.search = "";
    renderAs(<NavList />);
    expect(screen.queryByRole("link", { current: "page" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Applications/ })).toHaveAttribute("aria-expanded", "true");
  });

  it("shows Staff to admins only and hides My queue from auditors", async () => {
    const user = userEvent.setup();
    const { unmount } = renderAs(<NavList />, staffMe(["admin"]));
    expect(screen.getByRole("link", { name: "Staff" })).toHaveAttribute("href", "/staff");
    expect(screen.queryByRole("button", { name: /^Applications/ })).not.toBeInTheDocument();
    unmount();
    renderAs(<NavList />, staffMe(["auditor"]));
    await user.click(screen.getByRole("button", { name: /^Applications/ }));
    expect(screen.queryByRole("link", { name: "My queue" })).not.toBeInTheDocument();
  });

  it("badges Applications and ID checks with pending counts", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).startsWith("/api/identity-reviews")
        ? jsonResponse(200, page([1, 2, 3].map(() => ({})), "more"))
        : jsonResponse(200, { open_applications: 14, sla_breaches: 2, approval_rate_30d: null, median_hours_to_decision_30d: null, p90_hours_to_decision_30d: null, submitted_per_day: [] }),
    );
    renderAs(
      <NavCountsProvider>
        <NavList />
      </NavCountsProvider>,
    );
    expect(await screen.findByRole("button", { name: /^Applications\s*, 14 open$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Applications/ })).toHaveTextContent("14");
    expect(await screen.findByRole("button", { name: /^ID checks\s*, 3\+ pending$/ })).toBeInTheDocument();
  });
});

describe("MobileNav", () => {
  it("opens a focus-trapped drawer and closes with Escape", async () => {
    const user = userEvent.setup();
    renderAs(<MobileNav />);
    const opener = screen.getByRole("button", { name: "Open menu" });
    await user.click(opener);
    const drawer = screen.getByRole("dialog", { name: "Menu" });
    expect(within(drawer).getByRole("button", { name: /^Applications/ })).toBeInTheDocument();
    expect(within(drawer).getByText(/LendWise Console v/)).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

describe("ConsoleSearch", () => {
  it("Ctrl+K focuses the search", async () => {
    const user = userEvent.setup();
    renderAs(<ConsoleSearch />);
    await user.keyboard("{Control>}k{/Control}");
    expect(screen.getByRole("combobox")).toHaveFocus();
  });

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
  it("shows the name, staff roles and the theme switch", () => {
    renderAs(<AccountMenu />, staffMe(["loan_officer", "auditor"]));
    expect(screen.getAllByText("Ann Mukasa").length).toBeGreaterThan(0);
    expect(screen.getByRole("radiogroup", { name: "Theme" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /log out/i })).toBeInTheDocument();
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

describe("Sidebar", () => {
  afterEach(() => {
    delete document.documentElement.dataset.sidebar;
    localStorage.clear();
  });

  it("collapses to an icon rail and back, remembering the choice", async () => {
    const user = userEvent.setup();
    nav.pathname = "/support";
    renderAs(<Sidebar />, staffMe(["operations"]));
    const toggle = screen.getByRole("button", { name: "Collapse sidebar" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await user.click(toggle);
    expect(document.documentElement.dataset.sidebar).toBe("collapsed");
    expect(localStorage.getItem("lw-sidebar")).toBe("collapsed");
    const support = screen.getByRole("link", { name: /^Support/ });
    expect(support).toHaveAttribute("aria-current", "page");
    expect(support).toHaveAttribute("title", "Support");
    expect(screen.queryByText("Service")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(document.documentElement.dataset.sidebar).toBeUndefined();
    expect(screen.getByText("Service")).toBeInTheDocument();
  });

  it("on the rail, items with submenus are plain links to their page", async () => {
    document.documentElement.dataset.sidebar = "collapsed";
    renderAs(<Sidebar />, staffMe(["credit_manager"]));
    expect(screen.getByRole("link", { name: /^Applications/ })).toHaveAttribute("href", "/applications");
    expect(screen.queryByRole("button", { name: /^Applications/ })).not.toBeInTheDocument();
  });
});

describe("Support in the shell", () => {
  it("badges Support with conversations that have unread borrower messages, and lists them in notifications", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).startsWith("/api/support/tickets")
        ? jsonResponse(200, { items: [{ staff_unread_count: 2 }, { staff_unread_count: 0 }, { staff_unread_count: 1 }], next_cursor: null })
        : jsonResponse(200, page([])),
    );
    renderAs(
      <NavCountsProvider>
        <NavList />
        <Notifications />
      </NavCountsProvider>,
      staffMe(["operations"]),
    );
    expect(await screen.findByRole("link", { name: /^Support\s*, 2 unread$/ })).toHaveAttribute("href", "/support");
    expect(fetchMock).toHaveBeenCalledWith("/api/support/tickets?status=open&limit=100", expect.anything());
    expect(screen.getByRole("link", { name: /2 support conversations with unread messages/ })).toHaveAttribute("href", "/support?status=open");
  });

  it("product roles never ask for support tickets", async () => {
    renderAs(
      <NavCountsProvider>
        <NavList />
      </NavCountsProvider>,
      staffMe(["product_manager"]),
    );
    await screen.findByRole("link", { name: /Products/ });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/api/support"))).toBe(false);
    expect(screen.queryByRole("link", { name: /^Support/ })).not.toBeInTheDocument();
  });
});

describe("TopBar", () => {
  it("names the current page and offers the day/night switch", async () => {
    const user = userEvent.setup();
    nav.pathname = "/support/t-1";
    renderAs(<TopBar />, staffMe(["operations"]));
    expect(screen.getByTestId("topbar-title")).toHaveTextContent("Support");
    const sw = screen.getAllByRole("switch", { name: "Dark mode" })[0];
    expect(sw).toHaveAttribute("aria-checked", "false");
    await user.click(sw);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(sw).toHaveAttribute("aria-checked", "true");
    await user.click(sw);
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });

  it("search sends a customer query to the customers page", async () => {
    const user = userEvent.setup();
    renderAs(<ConsoleSearch />, staffMe(["operations"]));
    await user.type(screen.getByRole("combobox"), "Sarah N");
    await user.keyboard("{Enter}");
    expect(router.push).toHaveBeenCalledWith("/customers?query=Sarah%20N");
  });
});

describe("ThemeSwitch", () => {
  it("follows a theme change made elsewhere", async () => {
    renderAs(<ThemeSwitch />);
    const sw = screen.getByRole("switch", { name: "Dark mode" });
    document.documentElement.classList.add("dark");
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "true"));
    document.documentElement.classList.remove("dark");
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "false"));
  });
});
