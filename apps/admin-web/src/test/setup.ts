import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Shared next/navigation stand-in; tests import { router, nav } from "@/test/next-mocks" to inspect it.
import "./next-mocks";

// jsdom lacks these; defined directly (not stubbed) so tests that unstub their own globals keep them.
// Server-side tests opt into `@vitest-environment node`, where there is no window to patch.
if (typeof window !== "undefined") {
  window.scrollTo = () => {};
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia = ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
  // Radix (menus, selects, dialogs) measures with ResizeObserver and captures the pointer.
  window.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
  Element.prototype.hasPointerCapture ??= () => false;
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.setPointerCapture ??= () => {};
}

afterEach(() => cleanup());
