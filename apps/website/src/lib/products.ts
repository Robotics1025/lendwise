import "server-only";

import type { PublishedProduct } from "@lendwise/api-types";

import { FALLBACK_PRODUCT } from "@/content/pricing";

export interface ProductCatalogue {
  products: PublishedProduct[];
  /** The product the hero presents. */
  primary: PublishedProduct;
  /** "live" from the backend, "fallback" from placeholder config when no live catalogue is fetched. */
  source: "live" | "fallback";
}

/**
 * Returns the fallback placeholder catalogue without calling `/v1/loan-products/published`,
 * which was removed in ADR 0032 when pricing moved to credit levels. Keeping this local avoids
 * dead 404 requests and timeouts during builds and SSR.
 */
export async function getProductCatalogue(): Promise<ProductCatalogue> {
  return { products: [FALLBACK_PRODUCT], primary: FALLBACK_PRODUCT, source: "fallback" };
}
