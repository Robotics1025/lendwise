import { act, render, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { resetRecordTitles, useRecordTitle, useRecordTitleFor } from "./record-title";

afterEach(() => resetRecordTitles());

describe("record titles", () => {
  it("gives a detail page's readable name to the header for that path only", () => {
    function Page() {
      useRecordTitle("/loans/l-7", "Sarah Namutebi");
      return null;
    }
    const { unmount } = render(<Page />);
    expect(renderHook(() => useRecordTitleFor("/loans/l-7")).result.current).toBe("Sarah Namutebi");
    expect(renderHook(() => useRecordTitleFor("/loans/l-8")).result.current).toBeNull();
    act(() => unmount());
    expect(renderHook(() => useRecordTitleFor("/loans/l-7")).result.current).toBeNull();
  });

  it("ignores an empty name while the page is still loading", () => {
    renderHook(() => useRecordTitle("/chats/t-1", null));
    expect(renderHook(() => useRecordTitleFor("/chats/t-1")).result.current).toBeNull();
  });
});
