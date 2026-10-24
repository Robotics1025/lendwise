"use client";

import { useEffect, useState } from "react";
import type { DecisionView } from "./api-types";
import { getReasonCodes } from "./client-api";

/**
 * Borrower wording for a rejection's reason codes. Only `borrower_text` is ever shown (never the
 * internal label, the officer id or the officer's note). Returns null while loading or when the
 * catalogue is unavailable, so callers fall back to general wording.
 */
export function useReasonTexts(decision: DecisionView | null): string[] | null {
  const [texts, setTexts] = useState<string[] | null>(null);
  const codes = decision?.outcome === "reject" ? decision.reason_codes.join("|") : "";

  useEffect(() => {
    if (!codes) return;
    let cancelled = false;
    void getReasonCodes().then((result) => {
      if (cancelled || !result.ok || !Array.isArray(result.data)) return;
      const byCode = new Map(result.data.map((r) => [r.code, r.borrower_text]));
      const wanted = codes.split("|");
      setTexts(wanted.map((c) => byCode.get(c)).filter((t): t is string => Boolean(t)));
    });
    return () => {
      cancelled = true;
    };
  }, [codes]);

  return codes ? texts : null;
}
