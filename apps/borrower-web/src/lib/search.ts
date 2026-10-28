import { formatDate, formatUGX } from "@lendwise/ui";
import type { ApplicationView } from "./api-types";
import { FAQ } from "@/content/help";
import { formatTerm } from "./format";
import { statusLabel } from "./status";

export interface SearchResult {
  group: "Pages" | "Help" | "Your applications";
  title: string;
  detail?: string;
  href: string;
  /** Extra words that should find this result. */
  keywords: string;
}

const PAGES: SearchResult[] = [
  { group: "Pages", title: "Dashboard", href: "/", keywords: "home overview" },
  { group: "Pages", title: "Apply for a loan", href: "/apply", keywords: "new loan borrow cost quote check" },
  { group: "Pages", title: "My loans", href: "/loans", keywords: "loan schedule balance" },
  { group: "Pages", title: "Repayments", href: "/pay", keywords: "pay payment repay mobile money" },
  { group: "Pages", title: "Profile", href: "/profile", keywords: "account name email number mobile money airtel mtn" },
  { group: "Pages", title: "Support", href: "/help", keywords: "help contact call whatsapp email" },
  { group: "Help", title: "How to complain", href: "/help#complain", keywords: "complaint umra regulator" },
  { group: "Help", title: "Talk to us", href: "/help#contact", keywords: "call phone whatsapp email contact" },
];

const HELP: SearchResult[] = FAQ.map((item) => ({
  group: "Help",
  title: item.q,
  href: `/help#${item.id}`,
  keywords: item.a,
}));

export function applicationResults(apps: ApplicationView[]): SearchResult[] {
  return apps.map((app) => {
    const amount = formatUGX(app.amount);
    const status = statusLabel(app.status).label;
    return {
      group: "Your applications",
      title: `${amount} over ${formatTerm(app.term, app.term_unit)}`,
      detail: `${status} · ${formatDate(app.submitted_at)}`,
      href: `/applications/${encodeURIComponent(app.id)}`,
      // Digits without separators so "500000" and "500,000" both match.
      keywords: `${status} ${formatDate(app.submitted_at)} ${app.amount} ${amount.replace(/[^\d]/g, "")} application loan`,
    };
  });
}

function normalise(text: string): string {
  return text.toLowerCase().replace(/,/g, "");
}

/** Every word of the query must appear in the result's title, detail or keywords. */
export function search(query: string, applications: SearchResult[] = [], limit = 8): SearchResult[] {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return [...PAGES, ...HELP, ...applications]
    .filter((r) => {
      const haystack = normalise(`${r.title} ${r.detail ?? ""} ${r.keywords}`);
      return words.every((w) => haystack.includes(w));
    })
    .slice(0, limit);
}
