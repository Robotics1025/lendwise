// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { APP_STORE_URL, getAppUrl } from "./site";

describe("calls to action", () => {
  it("open the app's store listing", () => {
    expect(getAppUrl()).toBe(APP_STORE_URL);
    expect(APP_STORE_URL).toMatch(/^https:\/\/play\.google\.com\/store\/apps\/details\?id=/);
  });

  it("never send people to a web sign-in or sign-up", () => {
    const dir = fileURLToPath(new URL("../components/", import.meta.url));
    const files = [
      ...readdirSync(dir).filter((f) => f.endsWith(".tsx")).map((f) => dir + f),
      ...readdirSync(dir + "figma/").filter((f) => f.endsWith(".tsx")).map((f) => dir + "figma/" + f),
    ];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/\/signin|\/signup|Sign in/);
    }
  });

  it("render per request in the Worker build; only the static export prerenders", () => {
    const layout = readFileSync(fileURLToPath(new URL("../app/layout.tsx", import.meta.url)), "utf8");
    expect(layout).toMatch(
      /^export const dynamic = process\.env\.LENDWISE_STATIC_EXPORT === "1" \? "force-static" : "force-dynamic";$/m,
    );
  });
});
