// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

import { applyUrl, signInUrl } from "./site";

describe("borrower portal links", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("read BORROWER_PORTAL_URL when called, not when the module loads", () => {
    vi.stubEnv("BORROWER_PORTAL_URL", "https://portal.example.test/");
    expect(signInUrl()).toBe("https://portal.example.test/signin");
    vi.stubEnv("BORROWER_PORTAL_URL", "https://other.example.test");
    expect(applyUrl()).toBe("https://other.example.test/signup");
  });

  it("fall back to the local portal when unset", () => {
    vi.stubEnv("BORROWER_PORTAL_URL", "");
    expect(signInUrl()).toBe("http://localhost:3000/signin");
  });

  it("are rendered per request, so a Worker var change applies without a rebuild", () => {
    const layout = readFileSync(fileURLToPath(new URL("../app/layout.tsx", import.meta.url)), "utf8");
    expect(layout).toMatch(/^export const dynamic = "force-dynamic";$/m);
  });
});
