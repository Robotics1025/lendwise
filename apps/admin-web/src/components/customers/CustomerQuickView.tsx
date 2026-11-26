"use client";

import type { Customer } from "@lendwise/api-types";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { StatusBadge } from "@/components/app/StatusBadge";
import { ErrorState } from "@/components/StateViews";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatDay } from "@/lib/format";
import { getCustomer } from "@/lib/servicing-api";

import { ContactActions } from "./ContactActions";

type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; customer: Customer };

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium text-foreground">{value}</dd>
    </div>
  );
}

/**
 * The eye button's side panel: who the customer is, how to reach them, and a link to the full
 * profile, without leaving the list. Loads GET /v1/customers/{id} when it opens.
 */
export function CustomerQuickView({ customerId, fallbackName, onClose }: { customerId: string | null; fallbackName?: string; onClose: () => void }) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });

  useEffect(() => {
    if (!customerId) return;
    let live = true;
    setLoad({ kind: "loading" });
    void getCustomer(customerId).then((r) => live && setLoad(r.ok ? { kind: "loaded", customer: r.data } : { kind: "error", error: r }));
    return () => {
      live = false;
    };
  }, [customerId]);

  const c = load.kind === "loaded" ? load.customer : null;
  const name = c?.full_name ?? fallbackName ?? "Customer";
  const phone = c?.mobile_money_number ?? c?.sign_in_phone ?? null;

  return (
    <Sheet open={customerId !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <SheetContent className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b border-border">
          <SheetTitle>Customer</SheetTitle>
          <SheetDescription className="sr-only">A short view of {name}. Open the profile for everything.</SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5">
          {load.kind === "loading" ? (
            <div role="status" className="grid justify-items-center gap-3 pt-4">
              <span className="sr-only">Loading…</span>
              <Skeleton aria-hidden="true" className="size-20 rounded-full" />
              <Skeleton aria-hidden="true" className="h-5 w-40" />
              <Skeleton aria-hidden="true" className="h-4 w-28" />
              <Skeleton aria-hidden="true" className="mt-4 h-40 w-full rounded-xl" />
            </div>
          ) : load.kind === "error" ? (
            <ErrorState error={load.error} onRetry={() => customerId && void getCustomer(customerId).then((r) => setLoad(r.ok ? { kind: "loaded", customer: r.data } : { kind: "error", error: r }))} />
          ) : c ? (
            <>
              <div className="grid justify-items-center gap-2 text-center">
                <span aria-hidden="true" className="flex size-20 items-center justify-center rounded-full bg-accent text-2xl font-bold text-accent-foreground ring-4 ring-card shadow-soft">
                  {initials(name) || "?"}
                </span>
                <p className="text-lg font-bold text-foreground">{name}</p>
                <p className="text-sm text-muted-foreground">Joined {formatDay(c.created_at)}</p>
                <span className="flex flex-wrap justify-center gap-2 pt-1">
                  <StatusBadge kind="identity" status={c.identity.status} />
                  {!c.active ? <StatusBadge tone="neutral" label="Account off" /> : null}
                </span>
              </div>
              <ContactActions name={name} phone={phone} size="full" />
              <dl className="divide-y divide-border rounded-xl border border-border px-4">
                <Row label="Mobile money" value={c.mobile_money_number ?? "Not added"} />
                <Row label="Sign-in phone" value={c.sign_in_phone ?? "—"} />
                <Row label="Email" value={c.email ?? "—"} />
                <Row label="District" value={c.profile?.district ?? "—"} />
                <Row label="Last signed in" value={c.last_sign_in_at ? formatDateTime(c.last_sign_in_at) : "Never"} />
              </dl>
            </>
          ) : null}
        </div>
        {customerId ? (
          <div className="border-t border-border p-4">
            <Button asChild variant="outline" className="w-full">
              <Link href={`/customers/${encodeURIComponent(customerId)}`} onClick={onClose}>
                Open full profile
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
