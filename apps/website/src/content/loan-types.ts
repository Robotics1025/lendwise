import type { IconName } from "@/components/Icon";

/**
 * Loan types from the owner's reference. A type is shown as available only when a product with its
 * product_id is published (GET /v1/loan-products/published); the others say "Coming soon".
 * `name` and `summary` are the wording on the design's service cards.
 */
export const LOAN_TYPES: { productId: string; title: string; name: string; blurb: string; summary: string; icon: IconName }[] = [
  {
    productId: "quick-loan",
    title: "Quick Loans",
    name: "Quick loan",
    blurb: "A small loan for a few days or weeks, repaid in one payment.",
    summary: "A small loan for a few days or weeks, sent straight to your mobile money line.",
    icon: "clock",
  },
  {
    productId: "business-loan",
    title: "Business Loans",
    name: "Business loan",
    blurb: "Stock, equipment or a slow month for your business.",
    summary: "For stock, equipment or a slow month in your business, with every cost shown first.",
    icon: "briefcase",
  },
  {
    productId: "personal-loan",
    title: "Personal Loans",
    name: "Personal loan",
    blurb: "For your own plans, paid to your mobile money.",
    summary: "A loan for your own plans, paid to your mobile money, with every cost shown first.",
    icon: "user",
  },
  {
    productId: "education-loan",
    title: "Education Loans",
    name: "Education loan",
    blurb: "School fees and learning costs, spread over months.",
    summary: "School fees and learning costs, spread over months.",
    icon: "graduation-cap",
  },
  {
    productId: "emergency-loan",
    title: "Emergency Loans",
    name: "Emergency loan",
    blurb: "When something unexpected can't wait.",
    summary: "When something unexpected can't wait.",
    icon: "heart-pulse",
  },
];

/** The three loan types on the design's "Our Services" cards, in the design's order. */
export const FEATURED_LOAN_TYPES = ["personal-loan", "business-loan", "quick-loan"] as const;
