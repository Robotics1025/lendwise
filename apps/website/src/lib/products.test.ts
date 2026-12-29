// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { FALLBACK_PRODUCT } from "@/content/pricing";

import { getProductCatalogue } from "./products";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getProductCatalogue", () => {
  it("returns the fallback catalogue without fetching the removed loan-products endpoint", async () => {
    const fetchSpy = vi.fn(() => {
      throw new Error("fetch should not be called");
    });
    vi.stubGlobal("fetch", fetchSpy);

    const catalogue = await getProductCatalogue();

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(catalogue).toEqual({
      products: [FALLBACK_PRODUCT],
      primary: FALLBACK_PRODUCT,
      source: "fallback",
    });
  });
});
