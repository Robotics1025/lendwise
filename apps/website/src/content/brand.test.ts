// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { BRAND } from "./brand";

const SRC = fileURLToPath(new URL("..", import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

describe("BRAND", () => {
  it("is the only place the brand name is written, so the owner can rename it", () => {
    const offenders = files(SRC)
      .filter((path) => !path.endsWith(join("content", "brand.ts")))
      .filter((path) => readFileSync(path, "utf8").includes(BRAND.name))
      .map((path) => relative(SRC, path));
    expect(offenders).toEqual([]);
  });
});
