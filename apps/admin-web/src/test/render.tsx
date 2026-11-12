import type { Me } from "@lendwise/api-types";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";

import { MeProvider } from "@/components/shell/MeContext";
import { TooltipProvider } from "@/components/ui/tooltip";

import { staffMe } from "./fixtures";

export function renderAs(ui: ReactElement, me: Me = staffMe()) {
  // The root layout wraps every page in a TooltipProvider; so do the tests.
  return render(
    <MeProvider me={me}>
      <TooltipProvider>{ui}</TooltipProvider>
    </MeProvider>,
  );
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
