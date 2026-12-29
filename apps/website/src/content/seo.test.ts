// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { BRAND } from "./brand";
import { LEGAL } from "./legal";
import { buildJsonLd, OG_IMAGE_PATH, SEO_DESCRIPTION, SEO_TITLE, serializeJsonLd, SITE_URL } from "./seo";

const PUBLIC_DIR = fileURLToPath(new URL("../../public/", import.meta.url));

describe("SEO configuration", () => {
  it("targets the canonical custom domain and includes Uganda context", () => {
    expect(SITE_URL).toBe("https://lendwise.goodisonparkservices.com");
    expect(SEO_TITLE).toContain(BRAND.name);
    expect(SEO_TITLE).toContain("Uganda");
    expect(SEO_DESCRIPTION).toContain("MTN MoMo");
    expect(SEO_DESCRIPTION).toContain("Airtel Money");
  });

  it("builds valid FinancialService, WebSite and FAQPage JSON-LD without [TBC] leaks", () => {
    const jsonLd = buildJsonLd();
    const serialized = serializeJsonLd(jsonLd);
    expect(serialized).not.toContain("[TBC]");

    const graph = jsonLd["@graph"] as Record<string, unknown>[];
    const org = graph.find((node) => node["@type"] === "FinancialService");
    const website = graph.find((node) => node["@type"] === "WebSite");
    const faq = graph.find((node) => node["@type"] === "FAQPage");

    expect(org).toMatchObject({
      name: BRAND.name,
      legalName: LEGAL.entityName,
      url: SITE_URL,
      email: "support@goodisonparkservices.com",
      currenciesAccepted: "UGX",
    });
    expect(website).toMatchObject({ url: SITE_URL, inLanguage: "en-UG" });
    expect(faq).toBeDefined();
    expect(Array.isArray(faq?.mainEntity)).toBe(true);
    expect((faq?.mainEntity as unknown[]).length).toBeGreaterThanOrEqual(5);
  });

  it("escapes < in serialized JSON-LD", () => {
    expect(serializeJsonLd({ note: "</script><script>" })).not.toContain("</script>");
  });

  it("ships robots.txt, sitemap.xml and og-image.png in public/", () => {
    const robots = readFileSync(`${PUBLIC_DIR}robots.txt`, "utf8");
    const sitemap = readFileSync(`${PUBLIC_DIR}sitemap.xml`, "utf8");

    expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    expect(sitemap).toContain(`<loc>${SITE_URL}/</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_URL}/privacy</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_URL}/terms</loc>`);
    expect(sitemap).toContain(`<loc>${SITE_URL}/delete-account</loc>`);
    expect(existsSync(`${PUBLIC_DIR}${OG_IMAGE_PATH.replace(/^\//, "")}`)).toBe(true);
  });
});
