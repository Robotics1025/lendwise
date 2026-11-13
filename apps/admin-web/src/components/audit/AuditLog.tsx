"use client";

import type { AuditLogEntry } from "@lendwise/api-types";
import type { ColumnDef } from "@tanstack/react-table";
import { History, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useState } from "react";

import { DataTable, DateCell } from "@/components/app/DataTable";
import { LoadMore } from "@/components/lists/LoadMore";
import { FieldError } from "@/components/settings/FormDialog";
import { useMe } from "@/components/shell/MeContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ApiFailure } from "@/lib/client-api";
import { formatDateTime, humanise } from "@/lib/format";
import { canReadCustomers, isUuid, shortId } from "@/lib/servicing";
import { listAuditLog } from "@/lib/servicing-api";

const PAGE = 50;
type Load = { kind: "loading" } | { kind: "error"; error: ApiFailure } | { kind: "loaded"; items: AuditLogEntry[]; next: string | null };

/** "identity.verified" → "Identity verified"; "staff.roles_changed" → "Staff roles changed". */
export function actionLabel(action: string): string {
  return humanise(action.replace(/[._]/g, " "));
}

/** Customer accounts link to the customer page; staff-account actions do not (those ids are staff). */
function isStaffAction(action: string): boolean {
  return action.startsWith("staff");
}

function columns(meId: string, linkCustomers: boolean): ColumnDef<AuditLogEntry, unknown>[] {
  return [
    {
      id: "action",
      header: "What happened",
      accessorFn: (e) => e.action,
      filterFn: (row, id, value) => !value || row.getValue(id) === value,
      cell: ({ row }) => (
        <span className="grid">
          <span className="text-sm font-semibold text-foreground">{actionLabel(row.original.action)}</span>
          <code className="text-xs text-muted-foreground">{row.original.action}</code>
        </span>
      ),
    },
    {
      id: "by",
      header: "Done by",
      accessorFn: (e) => e.actor_id,
      cell: ({ row }) =>
        row.original.actor_id === meId ? (
          <span className="font-medium">You</span>
        ) : (
          <span className="font-mono text-xs text-muted-foreground" title={row.original.actor_id}>
            {shortId(row.original.actor_id)}
          </span>
        ),
    },
    {
      id: "account",
      header: "Account",
      accessorFn: (e) => e.account_id,
      meta: { className: "hidden md:table-cell" },
      cell: ({ row }) => {
        const e = row.original;
        return linkCustomers && !isStaffAction(e.action) ? (
          <Link href={`/customers/${encodeURIComponent(e.account_id)}`} title={e.account_id} className="font-mono text-xs text-foreground hover:underline">
            {shortId(e.account_id)}
            <span className="sr-only"> (open customer {e.account_id})</span>
          </Link>
        ) : (
          <span className="font-mono text-xs text-muted-foreground" title={e.account_id}>
            {shortId(e.account_id)}
          </span>
        );
      },
    },
    {
      id: "details",
      header: "Details",
      enableSorting: false,
      meta: { className: "hidden lg:table-cell" },
      cell: ({ row }) => {
        const details = Object.entries(row.original.detail ?? {});
        return details.length ? (
          <dl className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
            {details.map(([k, v]) => (
              <div key={k} className="flex gap-1">
                <dt className="text-muted-foreground">{humanise(k)}:</dt>
                <dd className="font-mono">{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
    {
      id: "when",
      header: "When",
      accessorFn: (e) => e.occurred_at,
      meta: { className: "text-right" },
      cell: ({ row }) => (
        <span className="grid justify-items-end">
          <DateCell iso={row.original.occurred_at} text={formatDateTime(row.original.occurred_at)} />
        </span>
      ),
    },
  ];
}

/**
 * Settings › Audit log (auditors, admins, credit managers): who did what and when, newest first.
 * The account filter asks the API; what happened and who did it filter the loaded entries.
 */
export function AuditLog({ initialAccount = "" }: { initialAccount?: string }) {
  const me = useMe();
  const linkCustomers = canReadCustomers(me.roles);
  const accountId = useId();
  const [draft, setDraft] = useState(initialAccount);
  const [account, setAccount] = useState(isUuid(initialAccount) ? initialAccount.trim() : "");
  const [invalid, setInvalid] = useState(initialAccount !== "" && !isUuid(initialAccount));
  const [actor, setActor] = useState("");
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [more, setMore] = useState<{ busy: boolean; error: ApiFailure | null }>({ busy: false, error: null });

  const fetchFirst = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await listAuditLog({ accountId: account || undefined, limit: PAGE });
    setLoad(result.ok ? { kind: "loaded", items: result.data.items, next: result.data.next_cursor } : { kind: "error", error: result });
  }, [account]);
  useEffect(() => {
    void fetchFirst();
  }, [fetchFirst]);

  async function loadMore() {
    if (load.kind !== "loaded" || !load.next) return;
    setMore({ busy: true, error: null });
    const result = await listAuditLog({ accountId: account || undefined, cursor: load.next, limit: PAGE });
    if (result.ok) {
      setLoad({ kind: "loaded", items: [...load.items, ...result.data.items], next: result.data.next_cursor });
      setMore({ busy: false, error: null });
    } else setMore({ busy: false, error: result });
  }

  function applyAccount(value: string) {
    const v = value.trim();
    if (v && !isUuid(v)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setAccount(v);
  }

  const actions = useMemo(() => (load.kind === "loaded" ? [...new Set(load.items.map((e) => e.action))].sort() : []), [load]);
  const rows = useMemo(() => {
    if (load.kind !== "loaded") return [];
    const who = actor.trim().toLowerCase();
    return load.items.filter((e) => !who || e.actor_id.toLowerCase().includes(who) || (who === "me" && e.actor_id === me.id));
  }, [load, actor, me.id]);
  const cols = useMemo(() => columns(me.id, linkCustomers), [me.id, linkCustomers]);

  const accountForm = (
    <form
      className="grid gap-1.5 sm:max-w-xl"
      onSubmit={(e) => {
        e.preventDefault();
        applyAccount(draft);
      }}
    >
      <label htmlFor={accountId} className="text-sm font-medium">
        Account id
      </label>
      <div className="flex gap-2">
        <Input
          id={accountId}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (!e.target.value) applyAccount("");
          }}
          placeholder="Full account id, to see one account only"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${accountId}-error` : undefined}
          className="h-10 font-mono placeholder:font-sans"
        />
        <Button type="submit" variant="outline" className="h-10">
          <Search aria-hidden="true" />
          Apply
        </Button>
      </div>
      {invalid ? <FieldError id={`${accountId}-error`}>Enter a full account id, like 3f2a1c4e-…-000000000001.</FieldError> : null}
    </form>
  );

  return (
    <DataTable
      title="Audit log"
      titleAs="h1"
      count={load.kind === "loaded" ? (load.next ? `${load.items.length}+` : load.items.length) : undefined}
      description="Who did what and when: ID checks and changes to staff accounts, newest first. Entries can't be changed."
      subheader={accountForm}
      caption="Audit log entries"
      columns={cols}
      data={rows}
      getRowId={(e) => e.id}
      loading={load.kind === "loading"}
      error={load.kind === "error" ? load.error : null}
      onRetry={() => void fetchFirst()}
      search={{ placeholder: "Done by: a staff id, or “me”", label: "Done by", value: actor, onChange: setActor }}
      filters={[{ id: "action", label: "What happened", allLabel: "All events", options: actions.map((a) => ({ value: a, label: actionLabel(a) })) }]}
      paging={{ mode: "client", pageSize: 10 }}
      footer={load.kind === "loaded" && (load.next || more.error) ? <LoadMore noun="entries" loaded={load.items.length} hasMore={!!load.next} busy={more.busy} error={more.error} onMore={() => void loadMore()} /> : undefined}
      empty={{ icon: History, title: account ? "Nothing recorded for this account" : "Nothing recorded yet", description: account ? "Clear the account id to see everything." : "Staff actions appear here as they happen." }}
    />
  );
}
