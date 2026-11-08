import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { internationalPhone } from "@/lib/auth/phone";
import { jsonResponse, routeFetch } from "@/test/http";

const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace, refresh: vi.fn() }) }));

const firebase = vi.hoisted(() => ({
  configured: true,
  send: vi.fn(),
}));
vi.mock("@/lib/firebase-client", () => ({
  isPhoneSignInConfigured: () => firebase.configured,
  sendSmsCode: firebase.send,
}));

const { PhoneForm } = await import("./PhoneForm");

beforeEach(() => {
  replace.mockClear();
  firebase.configured = true;
  firebase.send.mockReset();
  window.localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

async function enterNumber(number: string) {
  await userEvent.type(screen.getByLabelText("Phone number"), number);
  await userEvent.click(screen.getByRole("button", { name: "Continue" }));
}

describe("internationalPhone", () => {
  it("accepts the forms people type and refuses the rest", () => {
    expect(internationalPhone("0772 123456")).toBe("+256772123456");
    expect(internationalPhone("256772123456")).toBe("+256772123456");
    expect(internationalPhone("0412123456")).toBeNull();
  });
});

describe("PhoneForm", () => {
  it("refuses a bad number and sends nothing", async () => {
    render(<PhoneForm next="/" />);
    await enterNumber("12345");
    expect(await screen.findByRole("alert")).toHaveTextContent("Uganda mobile number");
    expect(firebase.send).not.toHaveBeenCalled();
  });

  it("sends the code, signs in, and shows the welcome step the first time", async () => {
    firebase.send.mockResolvedValue(async (code: string) => `token-for-${code}`);
    const fetchMock = routeFetch({ "/api/auth/phone": () => jsonResponse(200, { me: {} }) });
    render(<PhoneForm next="/" />);
    await enterNumber("0772123456");
    await userEvent.type(await screen.findByLabelText("SMS code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/welcome"));
    expect(firebase.send.mock.calls[0][0]).toBe("+256772123456");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ id_token: "token-for-123456" });
  });

  it("skips the welcome step once this browser has seen it", async () => {
    window.localStorage.setItem("lw_welcome_seen", "true");
    firebase.send.mockResolvedValue(async () => "token");
    routeFetch({ "/api/auth/phone": () => jsonResponse(200, { me: {} }) });
    render(<PhoneForm next="/loans" />);
    await enterNumber("0772123456");
    await userEvent.type(await screen.findByLabelText("SMS code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/loans"));
  });

  it("says when the code is wrong and stays on the form", async () => {
    firebase.send.mockResolvedValue(async () => {
      throw new Error("bad code");
    });
    render(<PhoneForm next="/" />);
    await enterNumber("0772123456");
    await userEvent.type(await screen.findByLabelText("SMS code"), "000000");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("wrong or has expired");
    expect(replace).not.toHaveBeenCalled();
  });

  it("explains when SMS isn't configured", () => {
    firebase.configured = false;
    render(<PhoneForm next="/" />);
    expect(screen.getByRole("alert")).toHaveTextContent("isn't set up");
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
  });
});
