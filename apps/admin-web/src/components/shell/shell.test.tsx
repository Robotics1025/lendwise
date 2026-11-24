import type { Me } from "@lendwise/api-types";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import { application, page, staffMe } from "@/test/fixtures";
import { expectNoAxeViolations } from "@/test/axe";
import { hardNav, nav, router } from "@/test/next-mocks";
import { jsonResponse, renderAs } from "@/test/render";

import { RecordTitle } from "@/lib/record-title";

import { AppHeader } from "./AppHeader";
import { AppSidebar } from "./AppSidebar";
import { ConsoleSearch } from "./ConsoleSearch";
import { NavCountsProvider } from "./NavCounts";
import { Notifications } from "./Notifications";

const METRICS = { open_applications: 14, sla_breaches: 2, approval_rate_30d: null, median_hours_to_decision_30d: null, p90_hours_to_decision_30d: null, submitted_per_day: [] };

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  nav.pathname = "/";
  nav.search = "";
  router.push.mockReset();
  hardNav.mockReset();
  document.cookie = "lw_sidebar=; max-age=0; path=/";
  fetchMock = vi.fn(async (url: string) => {
    const u = String(url);
    if (u.startsWith("/api/origination/metrics")) return jsonResponse(200, METRICS);
    if (u.startsWith("/api/support/tickets")) return jsonResponse(200, { items: [{ staff_unread_count: 2 }, { staff_unread_count: 0 }, { staff_unread_count: 1 }], next_cursor: null });
    if (u.startsWith("/api/identity-reviews")) return jsonResponse(200, page([{}, {}, {}], "more"));
    return jsonResponse(200, page([application({ id: "app-1001" })]));
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.classList.remove("dark");
  localStorage.clear();
});

function shell(ui: ReactElement, me: Me = staffMe(), defaultOpen = true) {
  return renderAs(
    <NavCountsProvider>
      <SidebarProvider defaultOpen={defaultOpen}>{ui}</SidebarProvider>
    </NavCountsProvider>,
    me,
  );
}

const menu = () => screen.getByRole("navigation", { name: "Main" });

describe("AppSidebar", () => {
  it("shows the five sections a credit manager may use, with the current page marked", async () => {
    nav.pathname = "/requests/applications/app-1";
    shell(<AppSidebar />, staffMe(["credit_manager"]));
    const main = menu();
    expect(within(main).getByRole("link", { name: /^Home/ })).toHaveAttribute("href", "/");
    // New requests live under Loans; the group opens on its own when you are there.
    expect(within(main).getByRole("button", { name: "Loans" })).toHaveAttribute("aria-expanded", "true");
    const requests = within(main).getByRole("link", { name: /^New requests/ });
    expect(requests).toHaveAttribute("href", "/requests");
    expect(requests).toHaveAttribute("aria-current", "page");
    expect(within(main).getByRole("link", { name: /^Customers/ })).toHaveAttribute("href", "/customers");
    expect(within(main).getByRole("link", { name: /^Chats/ })).toHaveAttribute("href", "/chats");
    expect(within(main).queryByRole("link", { name: "Staff" })).not.toBeInTheDocument();
  });

  it("opens a group on click and uses plain names", async () => {
    const user = userEvent.setup();
    shell(<AppSidebar />, staffMe(["operations"]));
    await user.click(within(menu()).getByRole("button", { name: "Loans" }));
    expect(within(menu()).getByRole("link", { name: "All loans" })).toHaveAttribute("href", "/loans");
    expect(within(menu()).getByRole("link", { name: "Late payers" })).toHaveAttribute("href", "/loans?tab=late");
    expect(within(menu()).queryByRole("link", { name: /^New requests/ })).not.toBeInTheDocument();
  });

  it("shows Staff and the audit log to admins only, under Settings", async () => {
    const user = userEvent.setup();
    shell(<AppSidebar />, staffMe(["admin"]));
    await user.click(within(menu()).getByRole("button", { name: "Settings" }));
    expect(within(menu()).getByRole("link", { name: "Staff" })).toHaveAttribute("href", "/settings/staff");
    expect(within(menu()).getByRole("link", { name: "Audit log" })).toHaveAttribute("href", "/settings/audit-log");
    expect(within(menu()).queryByRole("button", { name: "Loans" })).not.toBeInTheDocument();
  });

  it("badges New requests (applications plus ID checks) and Chats with what is waiting", async () => {
    nav.pathname = "/requests";
    shell(<AppSidebar />, staffMe(["credit_manager"]));
    expect(await within(menu()).findByRole("link", { name: /^New requests\s*, 17\+ waiting$/ })).toBeInTheDocument();
    expect(await within(menu()).findByRole("link", { name: /^Chats\s*, 2 unread$/ })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/support/tickets?status=open&limit=100", expect.anything());
  });

  it("product roles never ask for support tickets", async () => {
    shell(<AppSidebar />, staffMe(["product_manager"]));
    await screen.findByRole("button", { name: "Settings" });
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes("/api/support"))).toBe(false);
    expect(screen.queryByRole("link", { name: /^Chats/ })).not.toBeInTheDocument();
  });

  it("collapses to icons from the header and remembers it in a cookie", async () => {
    const user = userEvent.setup();
    const { container } = shell(
      <>
        <AppSidebar />
        <AppHeader />
      </>,
    );
    await user.click(within(screen.getByRole("banner")).getByRole("button", { name: "Show or hide the menu" }));
    expect(container.querySelector('[data-slot="sidebar"]')).toHaveAttribute("data-state", "collapsed");
    expect(document.cookie).toContain("lw_sidebar=false");
  });

  it("on the icon rail a group opens its pages in a menu", async () => {
    const user = userEvent.setup();
    shell(<AppSidebar />, staffMe(["operations"]), false);
    await user.click(within(menu()).getByRole("button", { name: "Loans" }));
    const flyout = await screen.findByRole("menu");
    expect(within(flyout).getByRole("menuitem", { name: "Payments" })).toHaveAttribute("href", "/loans?tab=payments");
  });

  it("is axe clean", async () => {
    nav.pathname = "/loans";
    const { container } = shell(<AppSidebar />, staffMe(["credit_manager"]));
    await screen.findByRole("link", { name: /^Applications\s*, 14 open$/ }, { timeout: 2000 }).catch(() => null);
    await expectNoAxeViolations(container);
  });
});

describe("AccountMenu", () => {
  it("shows the name and roles, switches theme and signs out", async () => {
    const user = userEvent.setup();
    shell(<AppSidebar />, staffMe(["loan_officer", "auditor"]));
    await user.click(screen.getByRole("button", { name: /^Your account:\s*Ann Mukasa/ }));
    const roles = screen.getByRole("list", { name: "Your roles" });
    expect(within(roles).getByText("Loan officer")).toBeInTheDocument();
    expect(within(roles).getByText("Auditor")).toBeInTheDocument();
    await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(localStorage.getItem("lw-theme")).toBe("dark");
    expect(screen.getByRole("menuitemradio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("menuitemradio", { name: "Light" }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(hardNav).toHaveBeenCalledWith("/signin"));
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/logout", expect.objectContaining({ method: "POST" }));
  });
});

describe("AppHeader", () => {
  it("shows where you are as breadcrumbs", () => {
    nav.pathname = "/requests/applications/app-1";
    shell(<AppHeader />, staffMe(["credit_manager"]));
    const crumbs = screen.getByRole("navigation", { name: "breadcrumb" });
    expect(within(crumbs).getByRole("link", { name: "New requests" })).toHaveAttribute("href", "/requests");
    expect(within(crumbs).getByRole("link", { name: "Loan applications" })).toHaveAttribute("href", "/requests");
    expect(screen.getByTestId("page-title")).toHaveTextContent("app-1");
  });

  it("names a detail page after its record once the page knows it", async () => {
    nav.pathname = "/chats/t-1";
    function Page() {
      return <RecordTitle title="Sarah Namutebi" />;
    }
    shell(
      <>
        <AppHeader />
        <Page />
      </>,
      staffMe(["operations"]),
    );
    await waitFor(() => expect(screen.getByTestId("page-title")).toHaveTextContent("Sarah Namutebi"));
    expect(within(screen.getByRole("navigation", { name: "breadcrumb" })).getByRole("link", { name: "Chats" })).toHaveAttribute("href", "/chats");
  });

  it("lists waiting work under the bell in plain words", async () => {
    const user = userEvent.setup();
    shell(<Notifications />, staffMe(["credit_manager"]));
    const bell = await screen.findByRole("button", { name: /Notifications, \d+ need attention/ });
    await user.click(bell);
    expect(await screen.findByRole("menuitem", { name: /2 applications have been waiting too long/ })).toHaveAttribute("href", "/requests?view=open");
    expect(screen.getByRole("menuitem", { name: /2 chats have unread messages/ })).toHaveAttribute("href", "/chats?status=open");
    expect(screen.getByRole("menuitem", { name: /3\+ ID checks to review/ })).toHaveAttribute("href", "/requests?tab=id-checks&status=pending");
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
    expect(router.push).toHaveBeenCalledWith("/requests/applications/app-1001");
  });

  it("only searches pages for roles without application access", async () => {
    const user = userEvent.setup();
    renderAs(<ConsoleSearch />, staffMe(["product_manager"]));
    await user.type(screen.getByRole("combobox"), "prod");
    expect(screen.getByRole("option", { name: /Products/ })).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends a customer query to the customers page", async () => {
    const user = userEvent.setup();
    renderAs(<ConsoleSearch />, staffMe(["operations"]));
    await user.type(screen.getByRole("combobox"), "Sarah N");
    await user.keyboard("{Enter}");
    expect(router.push).toHaveBeenCalledWith("/customers?query=Sarah%20N");
  });
});
