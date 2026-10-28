import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { contrast, loadTokens, renderCss, renderDart } from "../scripts/build.mjs";

const tokens = loadTokens();
const color = (name, mode = "light") => {
  const entry = tokens.color[name];
  assert.ok(entry, `missing colour token ${name}`);
  return entry[mode];
};
const dist = (file) => readFileSync(new URL(`../dist/${file}`, import.meta.url), "utf8");

// Every colour token named in spec §5, with its light value fixed by the spec.
const SPEC_LIGHT = {
  "brand-navy": "#07213C",
  "brand-navy-2": "#1A2E44",
  "brand-mint": "#22D172",
  "brand-mint-hover": "#20B967",
  "brand-green-text": "#0E7A43",
  "accent-coral": "#F59565",
  surface: "#FFFFFF",
  "surface-raised": "#F5F7FA",
  text: "#07213C",
  "text-muted": "#4B5A6B",
  "text-on-dark-muted": "#C7D0DA",
  info: "#2563EB",
  warning: "#B45309",
  danger: "#B91C1C",
};

test("contrast helper matches known WCAG values", () => {
  assert.equal(contrast("#000000", "#FFFFFF").toFixed(1), "21.0");
  assert.equal(contrast("#FFFFFF", "#FFFFFF").toFixed(1), "1.0");
  // Order of arguments does not matter.
  assert.equal(contrast("#07213C", "#22D172"), contrast("#22D172", "#07213C"));
});

test("every spec §5 colour token exists with its spec light value and a dark value", () => {
  for (const [name, hex] of Object.entries(SPEC_LIGHT)) {
    assert.equal(color(name, "light"), hex, `${name} light value`);
    assert.match(color(name, "dark"), /^#[0-9A-F]{6}$/, `${name} dark value`);
  }
});

test("radius tokens follow spec §5 (cards 12, buttons 10, chips 999)", () => {
  assert.equal(tokens.radius.card, "12px");
  assert.equal(tokens.radius.button, "10px");
  assert.equal(tokens.radius.chip, "999px");
});

test("space tokens sit on the 8 px grid", () => {
  for (const [name, value] of Object.entries(tokens.space)) {
    assert.equal(Number.parseInt(value, 10) % 8, 0, `space ${name}=${value}`);
  }
});

test("brand-navy with white text passes AA", () => {
  assert.ok(contrast(color("brand-navy"), "#FFFFFF") >= 4.5);
});

test("navy text on mint (primary button) passes AA", () => {
  assert.ok(contrast("#07213C", "#22D172") >= 4.5);
  assert.ok(contrast(color("brand-navy"), color("brand-mint")) >= 4.5);
});

test("brand-green-text on white passes AA", () => {
  assert.ok(contrast(color("brand-green-text"), "#FFFFFF") >= 4.5);
});

test("text-muted on surface passes AA", () => {
  assert.ok(contrast(color("text-muted"), color("surface")) >= 4.5);
});

// Tokens used as text, the surfaces they sit on.
const TEXT_TOKENS = ["text", "text-muted", "brand-green-text", "info", "warning", "danger"];
const SURFACES = ["surface", "surface-raised"];

for (const mode of ["light", "dark"]) {
  test(`every ${mode}-mode text/surface pair passes AA`, () => {
    for (const fg of TEXT_TOKENS) {
      for (const bg of SURFACES) {
        const ratio = contrast(color(fg, mode), color(bg, mode));
        assert.ok(ratio >= 4.5, `${mode} ${fg} on ${bg}: ${ratio.toFixed(2)}`);
      }
    }
  });

  test(`${mode}-mode text on the navy surfaces passes AA`, () => {
    for (const bg of ["brand-navy", "brand-navy-2"]) {
      for (const fg of ["text-on-dark-muted", "brand-mint"]) {
        const ratio = contrast(color(fg, mode), color(bg, mode));
        assert.ok(ratio >= 4.5, `${mode} ${fg} on ${bg}: ${ratio.toFixed(2)}`);
      }
      assert.ok(contrast("#FFFFFF", color(bg, mode)) >= 4.5, `${mode} white on ${bg}`);
    }
  });
}

test("dark-mode primary button text (navy on mint) passes AA", () => {
  assert.ok(contrast(color("brand-navy", "dark"), color("brand-mint", "dark")) >= 4.5);
});

test("dist/tokens.css defines the light, dark and Tailwind theme variables", () => {
  const css = dist("tokens.css");
  assert.ok(css.includes("--color-brand-mint: #22D172"));
  assert.match(css, /:root\s*\{/);
  assert.match(css, /\.dark\s*\{/);
  assert.match(css, /@theme\s*\{/);
  assert.ok(css.includes("--radius-card: 12px"));
});

test("dist/lendwise_tokens.dart contains the mint colour", () => {
  assert.ok(dist("lendwise_tokens.dart").includes("Color(0xFF22D172)"));
});

test("committed dist files are up to date with tokens.json (run npm run build)", () => {
  assert.equal(dist("tokens.css"), renderCss(tokens));
  assert.equal(dist("lendwise_tokens.dart"), renderDart(tokens));
});
