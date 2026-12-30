import type { CustomerSummary, Me } from "@lendwise/api-types";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const clientApi = vi.hoisted(() => ({
  listApplications: vi.fn(),
}));
const servicingApi = vi.hoisted(() => ({
  listCustomers: vi.fn(),
  listStaffMessages: vi.fn(),
  sendStaffMessage: vi.fn(),
}));

vi.mock("@/lib/client-api", () => clientApi);
vi.mock("@/lib/servicing-api", () => servicingApi);

import { MeProvider } from "@/components/shell/MeContext";

import { SendMessage } from "./SendMessage";

const ADMIN: Me = {
  id: "admin-1",
  roles: ["admin"],
  email: "admin@lendwise.ug",
  phone_number: null,
  email_verified: true,
  display_name: "Admin One",
  mobile_money_number: null,
  onboarding_completed: true,
  identity_status: "verified",
  profile: null,
  avatar_version: null,
};

const CUSTOMERS: CustomerSummary[] = [
  {
    id: "acc-12345678",
    full_name: "Jane Doe",
    phone: "+256701648706",
    identity_status: "verified",
    created_at: "2026-12-01T00:00:00Z",
  },
  {
    id: "acc-87654321",
    full_name: "John Smith",
    phone: "+256772111222",
    identity_status: "verified",
    created_at: "2026-12-02T00:00:00Z",
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  clientApi.listApplications.mockResolvedValue({ ok: true, status: 200, data: { items: [], next_cursor: null } });
  servicingApi.listCustomers.mockResolvedValue({ ok: true, status: 200, data: { items: CUSTOMERS, next_cursor: null } });
  servicingApi.listStaffMessages.mockResolvedValue({ ok: true, status: 200, data: { items: [], next_cursor: null } });
});

describe("SendMessage customer search", () => {
  it("matches local Ugandan phone format against stored E.164 phone numbers", async () => {
    const user = userEvent.setup();
    render(
      <MeProvider me={ADMIN}>
        <SendMessage />
      </MeProvider>,
    );

    const search = await screen.findByLabelText("Find a customer");
    await user.type(search, "0701648706");

    expect(await screen.findByRole("option", { name: /Jane Doe/i })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /John Smith/i })).not.toBeInTheDocument();
  });
});
