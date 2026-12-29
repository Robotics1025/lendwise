import { BRAND } from "./brand";
import { FAQ } from "./faq";
import { LEGAL } from "./legal";

const DEFAULT_SITE_URL = "https://lendwise.goodisonparkservices.com";

export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || DEFAULT_SITE_URL).replace(/\/+$/, "");

export const SEO_TITLE = `${BRAND.name} Uganda — Mobile Money Loans with Every Shilling Shown`;

export const SEO_DESCRIPTION = `${BRAND.tagline} Borrow personal and business loans in Uganda sent directly to MTN MoMo or Airtel Money, with every shilling shown before you apply. Run by ${LEGAL.entityName}, Kampala.`;

export const SEO_KEYWORDS: string[] = [
  BRAND.name,
  `${BRAND.name} Uganda`,
  "mobile money loans Uganda",
  "personal loans Uganda",
  "business loans Uganda",
  "MTN MoMo loans",
  "Airtel Money loans",
  "online loans Kampala",
  "UGX loans",
  LEGAL.entityName,
];

export const OG_IMAGE_PATH = "/og-image.png";

const PLACEHOLDER_PATTERN = /\[TBC\]/;

export function buildJsonLd(): Record<string, unknown> {
  const organization: Record<string, unknown> = {
    "@type": "FinancialService",
    "@id": `${SITE_URL}/#organization`,
    name: BRAND.name,
    legalName: LEGAL.entityName,
    url: SITE_URL,
    logo: `${SITE_URL}/logo-mark.svg`,
    image: `${SITE_URL}${OG_IMAGE_PATH}`,
    description: SEO_DESCRIPTION,
    telephone: LEGAL.phone,
    currenciesAccepted: "UGX",
    areaServed: {
      "@type": "Country",
      name: "Uganda",
    },
    address: {
      "@type": "PostalAddress",
      streetAddress: "New Portbell Road, UICT – Nakawa Campus, P.O. Box 101366",
      addressLocality: "Kampala",
      addressCountry: "UG",
    },
  };

  if (!PLACEHOLDER_PATTERN.test(LEGAL.email)) {
    organization.email = LEGAL.email;
  }

  const faqEntries = FAQ.flatMap((group) => group.items)
    .filter((item) => !PLACEHOLDER_PATTERN.test(item.q) && !PLACEHOLDER_PATTERN.test(item.a))
    .map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    }));

  const graph: Record<string, unknown>[] = [
    organization,
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: BRAND.name,
      inLanguage: "en-UG",
      publisher: { "@id": `${SITE_URL}/#organization` },
    },
  ];

  if (faqEntries.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${SITE_URL}/#faq`,
      mainEntity: faqEntries,
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": graph,
  };
}

/** Escapes `<` so JSON-LD embedded in a `<script>` tag cannot close the tag early. */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
