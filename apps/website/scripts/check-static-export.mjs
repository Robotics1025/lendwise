#!/usr/bin/env node
// Run from apps/website after the static export (`npm run build:static`). Fails when dist/client
// is not fit to upload to Firebase Hosting:
// - index.html or 404.html is missing (the export did not prerender the pages);
// - Google Fonts were not self-hosted (vinext silently falls back to Google's CDN when the
//   download fails, which would send every visitor's IP to Google);
// - the HTML links to http://localhost: BORROWER_PORTAL_URL (or BACKEND_URL) was not set for the
//   build. A static page freezes these at build time. LENDWISE_ALLOW_LOCALHOST=1 allows a local
//   preview build.
import fs from "node:fs";
import path from "node:path";

const out = path.resolve("dist", "client");
const problems = [];

for (const page of ["index.html", "404.html"]) {
  if (!fs.existsSync(path.join(out, page))) problems.push(`dist/client/${page} is missing`);
}

function walk(dir, test, found = []) {
  if (!fs.existsSync(dir)) return found;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, test, found);
    else if (test(entry.name)) found.push(full);
  }
  return found;
}

if (walk(out, (name) => name.endsWith(".woff2")).length === 0) {
  problems.push("no .woff2 files in dist/client: Google Fonts were not self-hosted. Run the build again.");
}

if (process.env.LENDWISE_ALLOW_LOCALHOST !== "1") {
  for (const file of walk(out, (name) => name.endsWith(".html"))) {
    if (fs.readFileSync(file, "utf8").includes("http://localhost")) {
      problems.push(
        `${path.relative(out, file)} links to http://localhost: set BORROWER_PORTAL_URL for the build ` +
          "(or LENDWISE_ALLOW_LOCALHOST=1 for a local preview)",
      );
    }
  }
}

if (problems.length > 0) {
  for (const p of problems) console.error(`check-static-export: ${p}`);
  process.exit(1);
}
console.log(`check-static-export: dist/client is ready for Firebase Hosting`);
