#!/usr/bin/env node
// Fails a production build while any "[TBC]" placeholder remains in the website source, so
// unconfirmed legal values (licence numbers, entity name, contacts) can never ship by accident.
//
//   node scripts/check-placeholders.mjs [--build] [--dir <path>]
//
// Production = NODE_ENV=production or --build (the npm "prebuild" hook passes it, because npm
// does not set NODE_ENV before `next build` does). LENDWISE_ALLOW_PLACEHOLDERS=1 allows a local
// preview build.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const TOKEN = "[TBC]";
const SOURCE_EXT = /\.(ts|tsx|js|jsx|mjs|css|md|json)$/;
const TEST_FILE = /\.(test|spec)\.[a-z]+$/;

const args = process.argv.slice(2);
const dirIndex = args.indexOf("--dir");
const root = dirIndex >= 0 ? args[dirIndex + 1] : fileURLToPath(new URL("../src", import.meta.url));
const production = args.includes("--build") || process.env.NODE_ENV === "production";
const allowed = process.env.LENDWISE_ALLOW_PLACEHOLDERS === "1";

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (SOURCE_EXT.test(name) && !TEST_FILE.test(name)) yield path;
  }
}

const hits = [];
for (const file of walk(root)) {
  readFileSync(file, "utf8")
    .split("\n")
    .forEach((line, i) => {
      if (line.includes(TOKEN)) hits.push(`${relative(root, file)}:${i + 1}`);
    });
}

if (hits.length === 0) process.exit(0);

const summary = `${hits.length} "${TOKEN}" placeholder(s) remain:\n  ${hits.join("\n  ")}`;
if (production && !allowed) {
  console.error(
    `check-placeholders: refusing a production build. ${summary}\n` +
      "Fill them with approved values, or set LENDWISE_ALLOW_PLACEHOLDERS=1 for a local preview build.",
  );
  process.exit(1);
}
console.warn(`check-placeholders: ${summary}${production ? " (allowed by LENDWISE_ALLOW_PLACEHOLDERS=1)" : ""}`);
