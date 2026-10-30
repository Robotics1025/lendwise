#!/usr/bin/env node
// Run from an app folder after `vite build` (the apps' `cf:build` script). Fails when the Worker
// build is not fit to deploy:
// - dist/server/wrangler.json (the config `wrangler deploy` uses) is missing;
// - Google Fonts were not self-hosted. vinext downloads next/font/google files during the build
//   and silently falls back to loading them from Google's CDN at runtime when the download
//   fails (a flaky network). That would send every visitor's IP to Google, so rebuild instead.
import fs from "node:fs";
import path from "node:path";

const dist = path.resolve("dist");
const problems = [];

if (!fs.existsSync(path.join(dist, "server", "wrangler.json"))) {
  problems.push("dist/server/wrangler.json is missing: run `vite build` first");
}

function count(dir, test) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) n += count(full, test);
    else if (test(entry.name)) n += 1;
  }
  return n;
}

const usesGoogleFonts = count(path.resolve("src", "app"), (name) => /^layout\.[jt]sx?$/.test(name)) > 0 &&
  fs.readFileSync(path.resolve("src", "app", "layout.tsx"), "utf8").includes("next/font/google");
if (usesGoogleFonts && count(path.join(dist, "client"), (name) => name.endsWith(".woff2")) === 0) {
  problems.push(
    "no .woff2 files in dist/client: Google Fonts were not self-hosted (the download failed). " +
      "Run the build again; files already downloaded are cached in .vinext/fonts.",
  );
}

if (problems.length > 0) {
  for (const p of problems) console.error(`check-app-build: ${p}`);
  process.exit(1);
}
console.log("check-app-build: ok");
