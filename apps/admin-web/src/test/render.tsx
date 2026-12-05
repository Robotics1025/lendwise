import type { Me } from "@lendwise/api-types";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";

import { MeProvider } from "@/components/shell/MeContext";

import { staffMe } from "./fixtures";

export function renderAs(ui: ReactElement, me: Me = staffMe()) {
  return render(<MeProvider me={me}>{ui}</MeProvider>);
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
