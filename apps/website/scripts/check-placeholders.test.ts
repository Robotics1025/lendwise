// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(new URL("./check-placeholders.mjs", import.meta.url));

function fixture(content: string): string {
  const dir = mkdtempSync(join(tmpdir(), "lendwise-placeholders-"));
  mkdirSync(join(dir, "content"));
  writeFileSync(join(dir, "content", "legal.ts"), content);
  return dir;
}

function run(dir: string, env: Record<string, string | undefined>, extra: string[] = []) {
  const childEnv: Record<string, string | undefined> = { ...process.env };
  delete childEnv.NODE_ENV;
  delete childEnv.LENDWISE_ALLOW_PLACEHOLDERS;
  for (const [key, value] of Object.entries(env)) if (value !== undefined) childEnv[key] = value;
  return spawnSync(process.execPath, [SCRIPT, "--dir", dir, ...extra], { env: childEnv as NodeJS.ProcessEnv, encoding: "utf8" });
}

describe("check-placeholders", () => {
  const withTbc = 'export const LEGAL = { umraLicence: "[TBC]" };\n';
  const filled = 'export const LEGAL = { umraLicence: "UMRA/ML/123" };\n';

  it("fails a production build while any [TBC] remains", () => {
    const result = run(fixture(withTbc), { NODE_ENV: "production" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("legal.ts");
  });

  it("treats --build as production even without NODE_ENV", () => {
    expect(run(fixture(withTbc), {}, ["--build"]).status).toBe(1);
  });

  it("passes in production when placeholders are explicitly allowed", () => {
    expect(run(fixture(withTbc), { NODE_ENV: "production", LENDWISE_ALLOW_PLACEHOLDERS: "1" }).status).toBe(0);
  });

  it("passes outside production even with placeholders", () => {
    expect(run(fixture(withTbc), { NODE_ENV: "development" }).status).toBe(0);
  });

  it("passes in production when nothing is left to fill", () => {
    expect(run(fixture(filled), { NODE_ENV: "production" }).status).toBe(0);
  });

  it("ignores test files", () => {
    const dir = fixture(filled);
    writeFileSync(join(dir, "content", "legal.test.ts"), 'expect("[TBC]")');
    expect(run(dir, { NODE_ENV: "production" }).status).toBe(0);
  });
});
