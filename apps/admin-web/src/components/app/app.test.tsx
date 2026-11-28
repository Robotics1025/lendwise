import type { ColumnDef } from "@tanstack/react-table";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Link from "next/link";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { expectNoAxeViolations } from "@/test/axe";
import { router } from "@/test/next-mocks";

import { ConfirmDialog } from "./ConfirmDialog";
import { DataTable, statusColumn, statusOptions } from "./DataTable";
import { DetailCard, DetailLayout, DetailList } from "./DetailLayout";
import { EmptyState } from "./EmptyState";
import { PageHeader } from "./PageHeader";
import { StatCard } from "./StatCard";
import { StatusBadge, statusStyle } from "./StatusBadge";

interface Loan {
  id: string;
  name: string;
  status: "awaiting_payout" | "payout_failed" | "active" | "repaid";
}

const LOANS: Loan[] = Array.from({ length: 25 }, (_, i) => ({
  id: `loan-${String(i + 1).padStart(2, "0")}`,
  name: i === 3 ? "Sarah Namubiru" : `Borrower ${i + 1}`,
  status: i % 5 === 0 ? "payout_failed" : "active",
}));

const columns: ColumnDef<Loan, unknown>[] = [
  { accessorKey: "id", header: "Loan", cell: ({ row }) => <Link href={`/loans/${row.original.id}`}>{row.original.id}</Link> },
  { accessorKey: "name", header: "Customer" },
  statusColumn<Loan>({ id: "status", header: "Status", kind: "loan", get: (l) => l.status }),
];

describe("StatusBadge", () => {
  it("speaks plain language for every kind and falls back to the raw value", () => {
    expect(statusStyle("loan", "payout_failed")).toEqual({ label: "Money not sent", tone: "danger" });
    expect(statusStyle("application", "in_review").label).toBe("Being reviewed");
    expect(statusStyle("identity", "pending").label).toBe("To check");
    expect(statusStyle("payment", "unknown")).toEqual({ label: "Needs checking", tone: "warning" });
    expect(statusStyle("ticket", "open").label).toBe("Waiting for us");
    expect(statusStyle("loan", "brand_new")).toEqual({ label: "brand new", tone: "neutral" });
    render(<StatusBadge tone="warning" label="5 days late" />);
    expect(screen.getByText("5 days late").closest("[data-slot=status-badge]")).toHaveAttribute("data-tone", "warning");
  });
});

describe("DataTable (client mode)", () => {
  it("pages, searches, filters by status and sorts", async () => {
    const user = userEvent.setup();
    render(
      <DataTable
        caption="Loans"
        columns={columns}
        data={LOANS}
        search={{ placeholder: "Search loans" }}
        filters={[{ id: "status", label: "Status", options: statusOptions("loan") }]}
        paging={{ mode: "client", pageSize: 10 }}
      />,
    );
    const table = screen.getByRole("table", { name: "Loans" });
    expect(within(table).getAllByRole("row")).toHaveLength(11);
    expect(screen.getByText("Showing 1–10 of 25")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to next page" }));
    expect(screen.getByText("Showing 11–20 of 25")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to last page" }));
    expect(screen.getByText("Showing 21–25 of 25")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Go to first page" }));

    await user.type(screen.getByRole("searchbox", { name: "Search loans" }), "sarah");
    expect(within(table).getAllByRole("row")).toHaveLength(2);
    expect(within(table).getByText("Sarah Namubiru")).toBeInTheDocument();
    await user.clear(screen.getByRole("searchbox", { name: "Search loans" }));

    // Filters are shadcn faceted filter buttons; the pick shows on the button.
    await user.click(screen.getByRole("button", { name: "Status" }));
    await user.click(await screen.findByRole("menuitemradio", { name: "Money not sent" }));
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(6));
    expect(within(table).getAllByText("Money not sent")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Status: Money not sent" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(11));

    // Column titles open a sort menu (Ascending / Descending / Hide column).
    const header = within(table).getByRole("columnheader", { name: /Customer/ });
    expect(header).toHaveAttribute("aria-sort", "none");
    await user.click(within(header).getByRole("button"));
    await user.click(await screen.findByRole("menuitem", { name: "Ascending" }));
    expect(header).toHaveAttribute("aria-sort", "ascending");

    // Rows per page.
    await user.click(screen.getByRole("combobox", { name: "Rows per page" }));
    await user.click(await screen.findByRole("option", { name: "20" }));
    expect(screen.getByText("Showing 1–20 of 25")).toBeInTheDocument();
  }, 20_000);

  it("offers to clear filters when nothing matches, and shows its own empty state otherwise", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<DataTable caption="Loans" columns={columns} data={LOANS} search={{ placeholder: "Search loans" }} />);
    await user.type(screen.getByRole("searchbox"), "zzz");
    expect(screen.getByText("Nothing matches")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear search and filters" }));
    expect(screen.getByRole("searchbox")).toHaveValue("");
    unmount();
    render(<DataTable caption="Loans" columns={columns} data={[]} empty={{ title: "No loans yet", description: "Approved applications become loans here." }} />);
    expect(screen.getByText("No loans yet")).toBeInTheDocument();
  });

  it("shows skeleton rows while loading and the error with Retry", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    const { rerender, container } = render(<DataTable caption="Loans" columns={columns} data={[]} loading />);
    expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");
    expect(container.querySelectorAll("[data-slot=skeleton]").length).toBeGreaterThan(0);
    rerender(
      <DataTable
        caption="Loans"
        columns={columns}
        data={[]}
        error={{ ok: false, status: 502, code: "backend_unavailable", message: "The lending service is not answering.", detail: null }}
        onRetry={retry}
      />,
    );
    expect(screen.getByText("Couldn't load loans")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalled();
  });

  it("opens a row on click but lets the link inside work on its own", async () => {
    const user = userEvent.setup();
    router.push.mockReset();
    render(<DataTable caption="Loans" columns={columns} data={LOANS.slice(0, 2)} rowHref={(l) => `/loans/${l.id}`} />);
    await user.click(screen.getByText("Borrower 2"));
    expect(router.push).toHaveBeenCalledWith("/loans/loan-02");
  });

  it("is axe clean", async () => {
    const { container } = render(
      <DataTable caption="Loans" columns={columns} data={LOANS} search={{ placeholder: "Search loans" }} filters={[{ id: "status", label: "Status", options: statusOptions("loan") }]} />,
    );
    await expectNoAxeViolations(container);
  });
});

describe("DataTable card", () => {
  it("puts the title, count, primary action, a Details link per row and a footer in one card, axe clean", async () => {
    const { container } = render(
      <DataTable
        title="Loans"
        titleAs="h1"
        count={1810}
        description="Every loan."
        actions={<button type="button">New loan</button>}
        caption="Loans"
        columns={columns}
        data={LOANS.slice(0, 3)}
        rowHref={(l) => `/loans/${l.id}`}
        rowLabel={(l) => l.name}
        footer={<p>3 loaded</p>}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Loans (1,810)");
    expect(screen.getByRole("button", { name: "New loan" })).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Open menu for Borrower 2" }));
    expect(await screen.findByRole("menuitem", { name: "Details for Borrower 2" })).toHaveAttribute("href", "/loans/loan-02");
    await user.keyboard("{Escape}");
    expect(screen.getByText("3 loaded")).toBeInTheDocument();
    expect(screen.getByText("Showing 1–3 of 3")).toBeInTheDocument();
    expect(screen.getByText("Page 1 of 1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go to next page" })).toBeDisabled();
    // Statuses are a dot and a word in rows.
    expect(screen.getAllByText("Repaying")[0]!.closest("[data-slot=status-badge]")).toHaveAttribute("data-variant", "dot");
    await expectNoAxeViolations(container);
  });

  it("shows each filter as a dashed button with its pick, and hides columns from View", async () => {
    const user = userEvent.setup();
    const filters = ["a", "b", "c"].map((id) => ({ id, label: id.toUpperCase(), options: [{ value: "x", label: "X" }], value: id === "a" ? "x" : "", onChange: vi.fn() }));
    render(<DataTable caption="Loans" columns={columns} data={LOANS} filters={filters} />);
    expect(screen.getByRole("button", { name: "A: X" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "B" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(filters[0]!.onChange).toHaveBeenCalledWith("");
    await user.click(screen.getByRole("button", { name: "View" }));
    await user.click(await screen.findByRole("menuitemcheckbox", { name: "Customer" }));
    expect(screen.queryByRole("columnheader", { name: /Customer/ })).not.toBeInTheDocument();
  });

  it("selects rows with checkboxes and reports them", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<DataTable caption="Loans" columns={columns} data={LOANS.slice(0, 3)} getRowId={(l) => l.id} rowLabel={(l) => l.name} selectable onSelectionChange={onSelect} />);
    expect(screen.getByText("0 of 3 row(s) selected.")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Select Borrower 2" }));
    expect(screen.getByText("1 of 3 row(s) selected.")).toBeInTheDocument();
    expect(onSelect).toHaveBeenLastCalledWith([expect.objectContaining({ id: "loan-02" })]);
    await user.click(screen.getByRole("checkbox", { name: "Select all rows on this page" }));
    expect(screen.getByText("3 of 3 row(s) selected.")).toBeInTheDocument();
  });

  it("lists pages with gaps", async () => {
    const { pageList } = await import("./DataTable");
    expect(pageList(0, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(pageList(0, 20)).toEqual([0, 1, 2, 3, "gap", 19]);
    expect(pageList(10, 20)).toEqual([0, "gap", 9, 10, 11, "gap", 19]);
    expect(pageList(19, 20)).toEqual([0, "gap", 16, 17, 18, 19]);
  });
});

describe("DataTable (server mode)", () => {
  it("hands paging, search and filters to the caller", async () => {
    const user = userEvent.setup();
    const onPage = vi.fn();
    const onSearch = vi.fn();
    render(
      <DataTable
        caption="Loans"
        columns={columns}
        data={LOANS.slice(0, 10)}
        search={{ placeholder: "Search loans", value: "", onChange: onSearch }}
        paging={{ mode: "server", pageIndex: 0, pageSize: 10, hasNextPage: true, onPageChange: onPage }}
      />,
    );
    expect(screen.getByText("Showing 1–10")).toBeInTheDocument();
    expect(screen.getByText("Page 1")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Go to last page" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go to previous page" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Go to next page" }));
    expect(onPage).toHaveBeenCalledWith(1);
    await user.type(screen.getByRole("searchbox"), "a");
    expect(onSearch).toHaveBeenCalledWith("a");
  });
});

describe("ConfirmDialog", () => {
  function Harness({ onConfirm }: { onConfirm: () => Promise<void> }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Send again
        </button>
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title="Send the money again?"
          description="We ask the provider first, so money never moves twice."
          confirmLabel="Send again"
          busy={busy}
          onConfirm={async () => {
            setBusy(true);
            await onConfirm();
            setBusy(false);
            setOpen(false);
          }}
        />
      </>
    );
  }

  it("confirms, waits for the action, closes and returns focus", async () => {
    const user = userEvent.setup();
    let finish = () => {};
    const action = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<Harness onConfirm={action} />);
    const opener = screen.getByRole("button", { name: "Send again" });
    await user.click(opener);
    const dialog = screen.getByRole("alertdialog", { name: "Send the money again?" });
    await user.click(within(dialog).getByRole("button", { name: "Send again" }));
    expect(action).toHaveBeenCalled();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it("Cancel closes without acting", async () => {
    const user = userEvent.setup();
    const action = vi.fn(async () => {});
    render(<Harness onConfirm={action} />);
    await user.click(screen.getByRole("button", { name: "Send again" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });
});

describe("page building blocks", () => {
  it("PageHeader, StatCard, EmptyState and DetailLayout render accessible structure", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TooltipProvider>
        <PageHeader title="Loans" description="Every loan we have paid out." actions={<button type="button">Export</button>} />
        <StatCard label="Late" value="UGX 4,200,000" hint="5 people are late" action={{ href: "/collections", label: "See late payers" }} tone="attention" />
        <StatCard label="Loading" value={null} />
        <EmptyState title="No chats yet" description="Customers' questions appear here." />
        <DetailLayout
          back={{ href: "/loans", label: "All loans" }}
          title="loan-01"
          status={<StatusBadge kind="loan" status="active" />}
          meta="Sarah Namubiru"
          tabs={[
            {
              value: "overview",
              label: "Overview",
              content: (
                <DetailCard title="Terms">
                  <DetailList items={[{ label: "Amount", value: "UGX 500,000" }]} />
                </DetailCard>
              ),
            },
            { value: "payments", label: "Payments", count: 4, content: <p>Payment rows</p> },
          ]}
        />
      </TooltipProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Loans" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See late payers" })).toHaveAttribute("href", "/collections");
    expect(screen.getByRole("link", { name: "All loans" })).toHaveAttribute("href", "/loans");
    expect(screen.getByRole("heading", { name: "Terms" })).toBeInTheDocument();
    expect(screen.getByText("UGX 500,000")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /Payments/ }));
    expect(screen.getByText("Payment rows")).toBeInTheDocument();
    await expectNoAxeViolations(container);
  });
});
