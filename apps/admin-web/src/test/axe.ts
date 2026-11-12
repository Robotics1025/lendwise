import axe from "axe-core";
import { expect } from "vitest";

/**
 * axe-core in jsdom (WCAG 2.0/2.1/2.2 A + AA). jsdom has no layout, so colour contrast is left to
 * the Playwright suite, which runs axe on the real pages in light and dark.
 */
export async function expectNoAxeViolations(container: Element) {
  const result = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false } },
  });
  expect(result.violations.map((v) => `${v.id}: ${v.help} @ ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}
