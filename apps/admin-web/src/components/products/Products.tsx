"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { Package, Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

import { DataTable } from "@/components/app/DataTable";
import { DetailCard, DetailLayout, DetailList } from "@/components/app/DetailLayout";
import { EmptyState } from "@/components/app/EmptyState";
import { ErrorState } from "@/components/app/ErrorState";
import { StatusBadge, type StatusTone } from "@/components/app/StatusBadge";
import { useMe } from "@/components/shell/MeContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getProduct, listProducts, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatTermRange, money } from "@/lib/format";
import { productName } from "@/lib/loans";
import { repaymentLabel, type ProductView, type TermsView, type VersionStatus, type VersionView } from "@/lib/products";
import { can } from "@/lib/roles";

import { TermsForm, type TermsFormMode } from "./TermsForm";
import { PublishDialog, RetireDialog } from "./VersionActions";

const range = (min: string, max: string) => `${money(min)} – ${money(max)}`;
/** "7–30 days · One payment", from the version's allowed terms (ADR 0007). */
export const termsLine = (t: TermsView) => `${formatTermRange(t.allowed_terms, t.term_unit)} · ${repaymentLabel(t.repayment_style)}`;
const fees = (t: TermsView) => (t.fees.length === 0 ? "None" : t.fees.map((f) => `${f.name} ${f.kind === "fixed" ? money(f.value) : `${f.value}%`}`).join(", "));

const VERSION: Record<VersionStatus, { label: string; tone: StatusTone }> = {
  draft: { label: "Draft", tone: "info" },
  published: { label: "Published", tone: "success" },
  retired: { label: "Retired", tone: "neutral" },
};
export const versionStatus = (s: VersionStatus) => VERSION[s] ?? { label: s, tone: "neutral" as const };

/** The version customers can apply for now, else the latest published one. */
const liveOf = (p: ProductView) => p.versions.find((v) => v.open_for_applications) ?? p.versions.find((v) => v.status === "published");

const COLUMNS: ColumnDef<ProductView, unknown>[] = [
  {
    id: "product",
    header: "Product",
    accessorFn: (p) => p.product_id,
    cell: ({ row }) => (
      <span className="flex min-w-0 items-center gap-3">
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
          <Package className="size-4" />
        </span>
        <span className="grid min-w-0">
          <Link href={`/settings/products/${encodeURIComponent(row.original.product_id)}`} className="truncate text-sm font-semibold text-foreground underline-offset-4 hover:underline">
            {productName(row.original.product_id)}
          </Link>
          <span className="truncate font-mono text-xs text-muted-foreground">{row.original.product_id}</span>
        </span>
      </span>
    ),
  },
  {
    id: "amounts",
    header: "Amounts",
    accessorFn: (p) => Number(liveOf(p)?.terms.max_amount ?? 0),
    meta: { className: "hidden text-right md:table-cell" },
    cell: ({ row }) => {
      const live = liveOf(row.original);
      return live ? <span className="font-medium tabular-nums text-foreground">{range(live.terms.min_amount, live.terms.max_amount)}</span> : <span className="text-muted-foreground">Not published yet</span>;
    },
  },
  {
    id: "rate",
    header: "Rate",
    accessorFn: (p) => Number(liveOf(p)?.terms.monthly_interest_rate ?? 0),
    meta: { className: "hidden lg:table-cell" },
    cell: ({ row }) => {
      const live = liveOf(row.original);
      return live ? <span className="whitespace-nowrap text-muted-foreground">{live.terms.monthly_interest_rate}% a month</span> : <span className="text-muted-foreground">—</span>;
    },
  },
  {
    id: "term",
    header: "Term",
    enableSorting: false,
    meta: { className: "hidden xl:table-cell" },
    cell: ({ row }) => {
      const live = liveOf(row.original);
      return <span className="text-muted-foreground">{live ? termsLine(live.terms) : "—"}</span>;
    },
  },
  {
    id: "status",
    header: "Status",
    accessorFn: (p) => (liveOf(p)?.open_for_applications ? "open" : liveOf(p) ? "published" : "draft"),
    cell: ({ row }) => {
      const live = liveOf(row.original);
      const drafts = row.original.versions.filter((v) => v.status === "draft").length;
      const sub = drafts ? `${drafts} draft${drafts === 1 ? "" : "s"} waiting for a checker` : undefined;
      return live?.open_for_applications ? (
        <StatusBadge variant="dot" tone="success" label={`Open, version ${live.version}`} sub={sub} />
      ) : live ? (
        <StatusBadge variant="dot" tone="neutral" label={`Closed, version ${live.version}`} sub={sub} />
      ) : (
        <StatusBadge variant="dot" tone="info" label="Draft only" sub={sub} />
      );
    },
  },
];

/** Settings › Products: every loan product with its live terms and drafts waiting for a checker. */
export function ProductList() {
  const me = useMe();
  const mayDraft = can(me.roles, "draftProducts");
  const [load, setLoad] = useState<{ kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: ProductView[] }>({ kind: "loading" });
  const [creating, setCreating] = useState(false);

  const fetchAll = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listProducts();
    setLoad(result.ok ? { kind: "loaded", items: result.data } : { kind: "error", error: result });
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  return (
    <>
      <DataTable
        title="Products"
        titleAs="h1"
        count={load.kind === "loaded" ? load.items.length : undefined}
        description="The loan products customers can apply for. Product managers draft terms; a different product approver publishes them."
        actions={
          mayDraft ? (
            <Button onClick={() => setCreating(true)}>
              <Plus aria-hidden="true" />
              New product
            </Button>
          ) : null
        }
        caption="Products"
        columns={COLUMNS}
        data={load.kind === "loaded" ? load.items : []}
        getRowId={(p) => p.product_id}
        loading={load.kind === "loading"}
        error={load.kind === "error" ? load.error : null}
        onRetry={() => void fetchAll()}
        search={{ placeholder: "Find a product" }}
        rowHref={(p) => `/settings/products/${encodeURIComponent(p.product_id)}`}
        rowLabel={(p) => productName(p.product_id)}
        empty={{ icon: Package, title: "No products yet", description: mayDraft ? "Create the first product draft." : "Products appear here once a product manager drafts one." }}
      />
      {creating ? <TermsForm mode={{ kind: "new-product" }} onClose={() => setCreating(false)} onSaved={() => void fetchAll()} /> : null}
    </>
  );
}

type Action = { kind: "terms"; mode: TermsFormMode } | { kind: "publish" | "retire"; version: VersionView } | null;

/** One product's versions, newest first, with the maker-checker actions each role may take. */
export function ProductDetail({ productId }: { productId: string }) {
  const me = useMe();
  const isManager = can(me.roles, "draftProducts");
  const isApprover = can(me.roles, "approveProducts");
  const [load, setLoad] = useState<{ kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; product: ProductView }>({ kind: "loading" });
  const [action, setAction] = useState<Action>(null);

  const fetchOne = useCallback(async () => {
    setLoad((l) => (l.kind === "loaded" ? l : { kind: "loading" }));
    const result = await getProduct(productId);
    setLoad(result.ok ? { kind: "loaded", product: result.data } : { kind: "error", error: result });
  }, [productId]);
  useEffect(() => {
    void fetchOne();
  }, [fetchOne]);

  const versions = useMemo(() => (load.kind === "loaded" ? [...load.product.versions].sort((a, b) => b.version - a.version) : []), [load]);
  const live = load.kind === "loaded" ? liveOf(load.product) : undefined;

  return (
    <>
      <DetailLayout
        back={{ href: "/settings/products", label: "Products" }}
        title={productName(productId)}
        status={live?.open_for_applications ? <StatusBadge tone="success" label="Open for applications" /> : load.kind === "loaded" ? <StatusBadge tone="neutral" label="Not open for applications" /> : undefined}
        meta={
          <>
            <span className="font-mono">{productId}</span>. Versions, newest first. Published terms are what customers are quoted.
          </>
        }
        actions={
          isManager && load.kind === "loaded" ? (
            <Button onClick={() => setAction({ kind: "terms", mode: { kind: "new-version", productId, from: versions[0]?.terms ?? null } })}>
              <Plus aria-hidden="true" />
              New draft version
            </Button>
          ) : undefined
        }
      >
        {load.kind === "loading" ? (
          <div role="status" className="grid gap-4">
            <span className="sr-only">Loading the product</span>
            <Skeleton className="h-48 rounded-2xl" />
            <Skeleton className="h-48 rounded-2xl" />
          </div>
        ) : load.kind === "error" ? (
          <ErrorState error={load.error} onRetry={() => void fetchOne()} title="Couldn't load this product" />
        ) : versions.length === 0 ? (
          <EmptyState icon={Package} title="No versions yet" />
        ) : (
          <div className="grid gap-4">
            {versions.map((v) => {
              const s = versionStatus(v.status);
              const buttons = [
                isManager && v.status === "draft" ? (
                  <Button key="revise" variant="outline" size="sm" onClick={() => setAction({ kind: "terms", mode: { kind: "revise", version: v } })} aria-label={`Change draft version ${v.version}`}>
                    <Pencil aria-hidden="true" />
                    Change
                  </Button>
                ) : null,
                isApprover && v.status === "draft" ? (
                  <Button key="publish" size="sm" onClick={() => setAction({ kind: "publish", version: v })} aria-label={`Publish version ${v.version}`}>
                    Publish
                  </Button>
                ) : null,
                isApprover && v.status === "published" ? (
                  <Button key="retire" variant="outline" size="sm" onClick={() => setAction({ kind: "retire", version: v })} aria-label={`Retire version ${v.version}`}>
                    Retire
                  </Button>
                ) : null,
              ].filter(Boolean);
              return (
                <section key={v.version} aria-label={`Version ${v.version}`} data-testid={`version-${v.version}`}>
                  <DetailCard
                    title={`Version ${v.version}`}
                    description={
                      <span className="flex flex-wrap items-center gap-2">
                        <StatusBadge tone={s.tone} label={s.label} />
                        {v.open_for_applications ? <StatusBadge tone="success" label="Open for applications" /> : null}
                      </span>
                    }
                    action={buttons.length ? <div className="flex flex-wrap justify-end gap-2">{buttons}</div> : undefined}
                  >
                    <DetailList
                      className="lg:grid-cols-3"
                      items={[
                        { label: "Amounts", value: <span className="tabular-nums">{range(v.terms.min_amount, v.terms.max_amount)}</span> },
                        { label: "Term", value: termsLine(v.terms) },
                        {
                          label: "Interest",
                          value: (
                            <>
                              {v.terms.monthly_interest_rate}% a month
                              <span className="block text-xs font-normal text-muted-foreground">
                                {v.terms.annual_interest_rate}% a year, {v.terms.interest_basis === "flat" ? "on the amount lent" : "on what is still owed"}
                              </span>
                            </>
                          ),
                        },
                        { label: "Fees", value: fees(v.terms) },
                        { label: "Made by", value: <span className="font-mono text-xs">{v.authors.join(", ")}</span> },
                        {
                          label: "Checked by",
                          value: v.approval ? (
                            <>
                              <span className="font-mono text-xs">{v.approval.approver_id}</span>
                              <span className="block text-xs font-normal text-muted-foreground">Reference {v.approval.reference}</span>
                            </>
                          ) : v.retirement ? (
                            `Retired ${formatDateTime(v.retirement.retired_at)}`
                          ) : (
                            "Not checked yet"
                          ),
                        },
                      ]}
                    />
                  </DetailCard>
                </section>
              );
            })}
          </div>
        )}
      </DetailLayout>

      {action?.kind === "terms" ? <TermsForm mode={action.mode} onClose={() => setAction(null)} onSaved={() => void fetchOne()} /> : null}
      {action?.kind === "publish" ? <PublishDialog version={action.version} onClose={() => setAction(null)} onDone={() => void fetchOne()} /> : null}
      {action?.kind === "retire" ? <RetireDialog version={action.version} onClose={() => setAction(null)} onDone={() => void fetchOne()} /> : null}
    </>
  );
}
