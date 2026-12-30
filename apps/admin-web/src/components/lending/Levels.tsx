"use client";

import type { LimitLevel, LimitPolicyTerms, LimitPolicyView } from "@lendwise/api-types";
import { useCallback, useEffect, useState } from "react";

import { useMe } from "@/components/shell/MeContext";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { Button, PageHeading, Skeleton } from "@/components/ui/kit";
import { Modal } from "@/components/ui/Modal";
import { alertDone, working } from "@/lib/alerts";
import { draftLimitPolicy, listLimitPolicies, publishLimitPolicy, reviseLimitPolicy } from "@/lib/client-api";
import { newIdempotencyKey } from "@/lib/idempotency";
import { dayText, fullMoney, plainMoney } from "@/lib/money";
import { can } from "@/lib/roles";
import { cn } from "@/lib/utils";

const pct = (v: string | null | undefined) => (v == null || v === "" ? "—" : `${Number(v)}%`);
const digits = (s: string) => s.replace(/[^\d]/g, "");

/** Figma "Lending rules / Create level" and "/ Edit level". */
function LevelDialog({
  base,
  index,
  canPublish,
  onClose,
  onSaved,
}: {
  base: LimitPolicyView;
  index: number | null;
  canPublish: boolean;
  onClose: () => void;
  onSaved: (publishError?: string) => void;
}) {
  const editing = index !== null;
  const current: LimitLevel | undefined = editing ? base.levels[index] : undefined;
  const number = editing ? current!.level : base.levels.length + 1;
  const [min, setMin] = useState(base.min_amount ? digits(String(base.min_amount)) : "");
  const [max, setMax] = useState(current ? digits(String(current.limit)) : "");
  const [rate, setRate] = useState(current?.monthly_interest_rate ? String(Number(current.monthly_interest_rate)) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key] = useState(() => newIdempotencyKey("levels"));
  const [publishKey] = useState(() => newIdempotencyKey("publish"));

  async function save() {
    if (!max || !rate) return setError("Enter the maximum amount and the interest rate.");
    if (min && Number(min) > Number(max)) return setError("The minimum amount can't be more than the maximum.");
    const level: LimitLevel = { ...(current ?? base.levels[base.levels.length - 1] ?? {}), level: number, limit: max, monthly_interest_rate: rate };
    const levels = editing ? base.levels.map((l, i) => (i === index ? level : l)) : [...base.levels, level];
    const terms: LimitPolicyTerms = { levels, start_level: base.start_level, default_after_days: base.default_after_days, min_amount: min || null };
    setBusy(true);
    setError(null);
    const result = await working(canPublish ? "Saving and publishing levels…" : "Saving the draft…", async () => {
      const r = await (base.status === "draft" ? reviseLimitPolicy(base.version, terms, key) : draftLimitPolicy(terms, key));
      if (!r.ok) return { ok: false as const, step: "draft" as const, message: r.message };
      if (!canPublish) return { ok: true as const, step: "saved" as const };
      const pub = await publishLimitPolicy(r.data.version, publishKey);
      if (!pub.ok) return { ok: false as const, step: "publish_failed" as const, message: pub.message };
      return { ok: true as const, step: "published" as const };
    });
    setBusy(false);
    if (result.step === "draft") return setError(result.message);
    if (result.step === "publish_failed") {
      onSaved(result.message);
      return;
    }
    onSaved();
    if (result.step === "published") {
      void alertDone("Levels published", "Every customer now gets the new limits and prices.");
    } else {
      void alertDone("Saved as a draft", "An admin must publish the change before customers see it.");
    }
  }

  return (
    <Modal
      title={editing ? "Edit borrowing level" : "Create borrowing level"}
      description={editing ? "Update the selected configuration." : "Add a new tier to the borrowing configuration."}
      onClose={onClose}
      width={500}
    >
      <div className="grid gap-4">
        <Field id="level-name" label="Level name" value={`Level ${number}`} disabled readOnly />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5">
          <Field id="level-min" label="Minimum amount (UGX)" placeholder="Enter value" inputMode="numeric" value={min ? plainMoney(min) : ""} onChange={(e) => setMin(digits(e.target.value))} />
          <Field id="level-max" label="Maximum amount (UGX)" placeholder="Enter value" inputMode="numeric" value={max ? plainMoney(max) : ""} onChange={(e) => setMax(digits(e.target.value))} />
        </div>
        <Field id="level-rate" label="Interest rate (%)" placeholder="Enter value" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d.]/g, ""))} />
        <p className="text-xs text-ink-2">Interest calculation and eligibility are validated by the backend.</p>
        {error ? (
          <p role="alert" className="text-xs text-red">
            {error}
          </p>
        ) : null}
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="soft" className="w-full sm:w-[140px]" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button className="w-full sm:w-[184px]" onClick={() => void save()} disabled={busy}>
            {busy ? "Saving…" : canPublish ? (editing ? "Save & publish" : "Create & publish") : editing ? "Save changes" : "Create level"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function LevelCard({ level, min, featured, onEdit }: { level: LimitLevel; min: string | null | undefined; featured: boolean; onEdit?: () => void }) {
  return (
    <article className={cn("lw-rise flex flex-col rounded-3xl p-6", featured ? "bg-brand text-white" : "bg-surface text-ink")}>
      <div className="flex items-start justify-between">
        <span aria-hidden="true" className={cn("text-xl tracking-[6px]", featured ? "text-[#ffd66b]" : "text-[#b8860b]")}>
          {"★".repeat(Math.min(level.level, 5))}
        </span>
        <span className={cn("text-[28px] font-semibold", featured ? "text-white/60" : "text-[#d9d7e6]")}>{String(level.level).padStart(2, "0")}</span>
      </div>
      <h3 className="mt-4 text-[22px] font-semibold">Level {level.level}</h3>
      <p className={cn("mt-3 text-xs", featured ? "text-[#e0deff]" : "text-ink-2")}>Maximum loan amount</p>
      <p className="mt-3 text-2xl font-semibold">{fullMoney(level.limit)}</p>
      <dl className={cn("mt-5 grid gap-4 border-t pt-5 text-xs", featured ? "border-white/30" : "border-[#e7e5ed]")}>
        <div className="flex justify-between">
          <dt className={featured ? "text-[#e0deff]" : "text-ink-2"}>Minimum amount</dt>
          <dd>{min ? plainMoney(min) : "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className={featured ? "text-[#e0deff]" : "text-ink-2"}>Interest rate</dt>
          <dd>{pct(level.monthly_interest_rate)}</dd>
        </div>
      </dl>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className={cn("mt-5 flex h-11 items-center justify-center gap-2 rounded-xl text-sm font-medium text-brand", featured ? "bg-white" : "bg-lavender-100 hover:bg-lavender-200")}
        >
          <Icon name="edit-2" className="size-5" />
          Edit level
        </button>
      ) : null}
    </article>
  );
}

/** Figma "LendWise / Borrowing levels". Admins can save and publish changes immediately. */
export function Levels() {
  const me = useMe();
  const canDraft = can(me.roles, "draftLimitPolicies");
  const canPublish = can(me.roles, "approveLimitPolicies");
  const [policies, setPolicies] = useState<LimitPolicyView[] | null | "error">(null);
  const [dialog, setDialog] = useState<{ index: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(() => newIdempotencyKey("publish"));

  const fetchAll = useCallback(async () => {
    const r = await listLimitPolicies();
    setPolicies(r.ok ? r.data : "error");
  }, []);
  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  const list = Array.isArray(policies) ? policies : [];
  const live = list.find((p) => p.status === "published") ?? null;
  const draft = list.find((p) => p.status === "draft") ?? null;
  const base = draft ?? live;
  const shown = draft ?? live;

  async function publish() {
    if (!draft) return;
    setBusy(true);
    setError(null);
    const r = await working("Publishing levels…", () => publishLimitPolicy(draft.version, key));
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setKey(newIdempotencyKey("publish"));
    void alertDone("Levels published", "Every customer now gets the new limits and prices.");
    void fetchAll();
  }

  const count = shown?.levels.length ?? 0;
  return (
    <>
      <PageHeading title="Borrowing levels" description="Configure customer borrowing limits at each level." />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">{policies === null ? "…" : `${count} borrowing ${count === 1 ? "level" : "levels"}`}</h2>
          <p className="mt-1 text-xs text-ink-2">Set a different loan limit and interest rate for every level.</p>
        </div>
        {canDraft && base ? (
          <Button className="h-11 w-[164px]" onClick={() => setDialog({ index: null })}>
            <Icon name="add" className="size-5" />
            Create level
          </Button>
        ) : null}
      </div>
      {draft ? (
        <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#fff4dc] px-6 py-4">
          <div>
            <p className="text-sm font-semibold text-ink">Unpublished changes</p>
            <p className="mt-1 text-xs text-ink-2">
              Saved {dayText(draft.created_at)}. Publish to apply them to every customer.
              {live ? ` Customers still get the live levels until then.` : ""}
            </p>
            {error ? <p className="mt-1 text-xs text-red">{error}</p> : null}
          </div>
          {canPublish ? (
            <Button className="h-11" onClick={() => void publish()} disabled={busy}>
              {busy ? "Publishing…" : "Publish changes"}
            </Button>
          ) : null}
        </div>
      ) : null}
      {policies === "error" ? <p className="rounded-3xl bg-surface p-6 text-sm text-ink-2">Couldn&apos;t load the levels. Refresh to try again.</p> : null}
      {policies === null ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[364px] rounded-3xl" />
          ))}
        </div>
      ) : null}
      {shown ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {shown.levels.map((l, i) => (
            <LevelCard key={l.level} level={l} min={shown.min_amount} featured={i === shown.levels.length - 1} onEdit={canDraft ? () => setDialog({ index: i }) : undefined} />
          ))}
        </div>
      ) : policies !== null && policies !== "error" ? (
        <p className="rounded-3xl bg-surface p-6 text-sm text-ink-2">No levels are set up yet, so customers can&apos;t borrow.</p>
      ) : null}
      <aside className="mt-8 flex items-start gap-4 rounded-2xl bg-lavender-100 px-6 py-5">
        <Icon name="security-user" className="mt-1 text-ink" />
        <div>
          <p className="text-sm font-medium text-ink">Automatic level progression</p>
          <p className="mt-1.5 text-xs text-ink-2">Customer eligibility remains system-managed. Additional levels can be configured when needed.</p>
        </div>
      </aside>
      {dialog && base ? (
        <LevelDialog
          base={base}
          index={dialog.index}
          canPublish={canPublish}
          onClose={() => setDialog(null)}
          onSaved={(publishError) => {
            setDialog(null);
            setError(publishError ?? null);
            void fetchAll();
          }}
        />
      ) : null}
    </>
  );
}
