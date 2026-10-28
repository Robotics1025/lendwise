"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getProduct, listProducts, type ApiFailure } from "@/lib/client-api";
import { formatDateTime, formatTermRange, money } from "@/lib/format";
import { repaymentLabel, type ProductView, type TermsView, type VersionView } from "@/lib/products";
import { can } from "@/lib/roles";

import { VersionStatusChip } from "../Chips";
import { Icon } from "../Icon";
import { useMe } from "../shell/MeContext";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "../StateViews";
import { TermsForm } from "./TermsForm";
import { PublishDialog, RetireDialog } from "./VersionActions";

const range = (min: string, max: string) => `${money(min)} – ${money(max)}`;
/** "7–30 days · One payment", from the version's allowed terms (ADR 0007). */
const terms = (t: TermsView) => `${formatTermRange(t.allowed_terms, t.term_unit)} · ${repaymentLabel(t.repayment_style)}`;

function OpenMarker() {
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-green-text">
      <Icon name="circle-check" size={14} />
      Open for applications
    </span>
  );
}

/** Product list: one card per product with its live version and pending drafts. */
export function ProductList() {
  const me = useMe();
  const [load, setLoad] = useState<{ kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: ProductView[] }>({ kind: "loading" });
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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
      <PageHeader
        title="Products"
        lead="Loan product terms. Product managers draft; a different product approver publishes (maker-checker)."
        actions={
          can(me.roles, "draftProducts") ? (
            <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
              <Icon name="plus" size={18} />
              New product
            </button>
          ) : null
        }
      />
      <div role="status" className={notice ? "alert-success mb-4" : "sr-only"}>
        {notice}
      </div>
      {load.kind === "loading" ? <LoadingState label="Loading products…" rows={3} /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchAll()} title="Couldn't load products" /> : null}
      {load.kind === "loaded" && load.items.length === 0 ? (
        <EmptyState icon="package" title="No products yet">
          {can(me.roles, "draftProducts") ? "Create the first product draft." : "Products appear here once a product manager drafts one."}
        </EmptyState>
      ) : null}
      {load.kind === "loaded" && load.items.length > 0 ? (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {load.items.map((p) => {
            const live = p.versions.find((v) => v.open_for_applications) ?? p.versions.find((v) => v.status === "published");
            const drafts = p.versions.filter((v) => v.status === "draft").length;
            return (
              <li key={p.product_id} className="card flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-lg font-semibold">
                    <Link href={`/products/${encodeURIComponent(p.product_id)}`} className="link font-mono">
                      {p.product_id}
                    </Link>
                  </h2>
                  {live ? <VersionStatusChip status="published" /> : <VersionStatusChip status={p.versions[0]?.status ?? "draft"} />}
                </div>
                {live ? (
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    <div className="col-span-2">
                      <dt className="dl-label">Live version</dt>
                      <dd className="flex flex-wrap items-center gap-2">
                        v{live.version} {live.open_for_applications ? <OpenMarker /> : null}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="dl-label">Amounts</dt>
                      <dd className="tabular-nums">{range(live.terms.min_amount, live.terms.max_amount)}</dd>
                    </div>
                    <div>
                      <dt className="dl-label">Rate</dt>
                      <dd>{live.terms.monthly_interest_rate}% / month</dd>
                    </div>
                    <div>
                      <dt className="dl-label">Term</dt>
                      <dd>{terms(live.terms)}</dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-sm text-text-muted">Not published yet.</p>
                )}
                <p className="mt-auto text-sm text-text-muted">
                  {p.versions.length} version{p.versions.length === 1 ? "" : "s"}
                  {drafts ? ` · ${drafts} draft${drafts === 1 ? "" : "s"} awaiting a checker` : ""}
                </p>
              </li>
            );
          })}
        </ul>
      ) : null}
      {creating ? (
        <TermsForm
          open
          mode={{ kind: "new-product" }}
          onClose={() => setCreating(false)}
          onSaved={(v) => {
            setNotice(`Draft v${v.version} of ${v.product_id} saved. A product approver can now publish it.`);
            void fetchAll();
          }}
        />
      ) : null}
    </>
  );
}

type Action = { kind: "revise" | "publish" | "retire"; version: VersionView } | { kind: "new-version" } | null;

/** One product's versions with maker-checker actions per role. */
export function ProductDetail({ productId }: { productId: string }) {
  const me = useMe();
  const isManager = can(me.roles, "draftProducts");
  const isApprover = can(me.roles, "approveProducts");
  const [load, setLoad] = useState<{ kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; product: ProductView }>({ kind: "loading" });
  const [action, setAction] = useState<Action>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetchOne = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await getProduct(productId);
    setLoad(result.ok ? { kind: "loaded", product: result.data } : { kind: "error", error: result });
  }, [productId]);
  useEffect(() => {
    void fetchOne();
  }, [fetchOne]);

  const done = (text: string) => () => {
    setNotice(text);
    void fetchOne();
  };

  const versions = load.kind === "loaded" ? [...load.product.versions].sort((a, b) => b.version - a.version) : [];

  return (
    <>
      <Link href="/products" className="link mb-2 inline-flex min-h-11 items-center gap-1 text-sm">
        <Icon name="arrow-left" size={16} />
        Products
      </Link>
      <PageHeader
        title={<span className="font-mono">{productId}</span>}
        lead="Versions, newest first. Published terms are what borrowers are quoted."
        actions={
          isManager && load.kind === "loaded" ? (
            <button type="button" className="btn-primary" onClick={() => setAction({ kind: "new-version" })}>
              <Icon name="plus" size={18} />
              New draft version
            </button>
          ) : null
        }
      />
      <div role="status" className={notice ? "alert-success mb-4" : "sr-only"}>
        {notice}
      </div>
      {load.kind === "loading" ? <LoadingState label="Loading product…" rows={3} /> : null}
      {load.kind === "error" ? <ErrorState error={load.error} onRetry={() => void fetchOne()} title="Couldn't load this product" /> : null}
      {load.kind === "loaded" ? (
        <div className="md:overflow-x-auto md:rounded-card md:border md:border-line md:bg-surface md:shadow-1">
          <table className="rtable w-full border-collapse text-sm">
            <caption className="sr-only">Versions of {productId}</caption>
            <thead>
              <tr>
                <th scope="col" className="th">Version</th>
                <th scope="col" className="th">Status</th>
                <th scope="col" className="th">Amounts</th>
                <th scope="col" className="th">Term</th>
                <th scope="col" className="th">Rate</th>
                <th scope="col" className="th">Fees</th>
                <th scope="col" className="th">Maker / checker</th>
                <th scope="col" className="th">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => {
                const authored = v.authors.includes(me.id);
                return (
                  <tr key={v.version}>
                    <td className="td font-semibold" data-label="Version">
                      v{v.version}
                    </td>
                    <td className="td" data-label="Status">
                      <span className="flex flex-col items-end gap-1 md:items-start">
                        <VersionStatusChip status={v.status} />
                        {v.open_for_applications ? <OpenMarker /> : null}
                      </span>
                    </td>
                    <td className="td tabular-nums" data-label="Amounts">
                      {range(v.terms.min_amount, v.terms.max_amount)}
                    </td>
                    <td className="td" data-label="Term">
                      {terms(v.terms)}
                    </td>
                    <td className="td" data-label="Rate">
                      <span className="text-right md:text-left">
                        {v.terms.monthly_interest_rate}% / month
                        <span className="block text-xs text-text-muted">
                          {v.terms.annual_interest_rate}% / year · {v.terms.interest_basis}
                        </span>
                      </span>
                    </td>
                    <td className="td" data-label="Fees">
                      {v.terms.fees.length === 0 ? "None" : v.terms.fees.map((f) => `${f.name} ${f.kind === "fixed" ? money(f.value) : `${f.value}%`}`).join(", ")}
                    </td>
                    <td className="td" data-label="Maker / checker">
                      <span className="text-right md:text-left">
                        <span className="font-mono text-xs">{v.authors.join(", ")}</span>
                        <span className="block text-xs text-text-muted">
                          {v.approval ? `Published by ${v.approval.approver_id} · ${v.approval.reference}` : v.retirement ? `Retired ${formatDateTime(v.retirement.retired_at)}` : "No checker yet"}
                        </span>
                      </span>
                    </td>
                    <td className="td" data-label="Actions">
                      <span className="flex flex-wrap justify-end gap-2 md:justify-start">
                        {isManager && v.status === "draft" ? (
                          <button type="button" className="btn-secondary btn-sm" onClick={() => setAction({ kind: "revise", version: v })}>
                            Revise
                          </button>
                        ) : null}
                        {isApprover && v.status === "draft" ? (
                          <button type="button" className="btn-primary btn-sm" onClick={() => setAction({ kind: "publish", version: v })} title={authored ? "You edited this version" : undefined}>
                            Publish…
                          </button>
                        ) : null}
                        {isApprover && v.status === "published" ? (
                          <button type="button" className="btn-secondary btn-sm" onClick={() => setAction({ kind: "retire", version: v })}>
                            Retire…
                          </button>
                        ) : null}
                        {!isManager && !isApprover ? <span className="text-text-muted">Read-only</span> : null}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {action?.kind === "new-version" && load.kind === "loaded" ? (
        <TermsForm open mode={{ kind: "new-version", productId, from: versions[0]?.terms ?? null }} onClose={() => setAction(null)} onSaved={(v) => done(`Draft v${v.version} saved.`)()} />
      ) : null}
      {action?.kind === "revise" ? <TermsForm open mode={{ kind: "revise", version: action.version }} onClose={() => setAction(null)} onSaved={(v) => done(`Draft v${v.version} revised.`)()} /> : null}
      {action?.kind === "publish" ? <PublishDialog open version={action.version} onClose={() => setAction(null)} onDone={(v) => done(`v${v.version} published and open for applications.`)()} /> : null}
      {action?.kind === "retire" ? <RetireDialog open version={action.version} onClose={() => setAction(null)} onDone={(v) => done(`v${v.version} retired.`)()} /> : null}
    </>
  );
}
