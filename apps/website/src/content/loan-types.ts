import type { IconName } from "@/components/Icon";

/**
 * Loan types from the owner's reference. A type is shown as available only when a product with its
 * product_id is published (GET /v1/loan-products/published); the others say "Coming soon".
 */
export const LOAN_TYPES: { productId: string; title: string; blurb: string; icon: IconName }[] = [
  { productId: "quick-loan", title: "Quick Loans", blurb: "A small loan for a few days or weeks, repaid in one payment.", icon: "clock" },
  { productId: "business-loan", title: "Business Loans", blurb: "Stock, equipment or a slow month for your business.", icon: "briefcase" },
  { productId: "personal-loan", title: "Personal Loans", blurb: "For your own plans, paid to your mobile money.", icon: "user" },
  { productId: "education-loan", title: "Education Loans", blurb: "School fees and learning costs, spread over months.", icon: "graduation-cap" },
  { productId: "emergency-loan", title: "Emergency Loans", blurb: "When something unexpected can't wait.", icon: "heart-pulse" },
];
