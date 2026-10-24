import "server-only";

import type { PublishedProduct } from "@zenka/api-types";

import { FALLBACK_PRODUCT, PRIMARY_PRODUCT_ID } from "@/content/pricing";

import { backendUrl } from "./backend";

export interface ProductCatalogue {
  products: PublishedProduct[];
  /** The product the hero and calculator present. */
  primary: PublishedProduct;
  /** "live" from the backend, "fallback" from placeholder config when it is unreachable. */
  source: "live" | "fallback";
}

/** Published products, cached 5 minutes; falls back to config so the page always renders. */
export async function getProductCatalogue(): Promise<ProductCatalogue> {
  try {
    const res = await fetch(backendUrl("/v1/loan-products/published"), {
      headers: { Accept: "application/json" },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) throw new Error(`products: HTTP ${res.status}`);
    const products = (await res.json()) as PublishedProduct[];
    if (!Array.isArray(products) || products.length === 0) throw new Error("products: none published");
    const primary = products.find((p) => p.product_id === PRIMARY_PRODUCT_ID) ?? products[0];
    return { products, primary, source: "live" };
  } catch {
    return { products: [FALLBACK_PRODUCT], primary: FALLBACK_PRODUCT, source: "fallback" };
  }
}
