"use client";

import type { Customer } from "@lendwise/api-types";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useMe } from "@/components/shell/MeContext";

import { initials } from "@/components/shell/MeContext";
import { Icon } from "@/components/ui/Icon";
import { Drawer } from "@/components/ui/Drawer";
import { LevelPill, Skeleton, StatusPill } from "@/components/ui/kit";
import { dayText, fullMoney, phoneText } from "@/lib/money";
import type { LoanView } from "@/lib/servicing";
import { getCustomer, listLoans } from "@/lib/servicing-api";
import { can } from "@/lib/roles";
import { identityPill, loanPill } from "@/lib/status";

import { customerRef, useBorrowerLimit } from "./data";

/** A customer opened from a list: identity, borrowing level and their loans. */
export function CustomerDrawer({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [c, setC] = useState<Customer | null>(null);
  const [loans, setLoans] = useState<LoanView[] | null>(null);
  const limit = useBorrowerLimit(id);
  const texts = can(useMe().roles, "sendMessages");
  useEffect(() => {
    void getCustomer(id).then((r) => r.ok && setC(r.data));
    void listLoans({ borrowerId: id, limit: 50 }).then((r) => setLoans(r.ok && Array.isArray(r.data) ? r.data : []));
  }, [id]);
  return (
    <Drawer
      title="Customer details"
      subtitle={customerRef(id)}
      onClose={onClose}
      footer={
        texts ? (
          <Link
            href={`/support/send?customer=${encodeURIComponent(id)}`}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-medium text-white hover:bg-brand-hover"
          >
            <Icon name="send" className="size-4" />
            Send message
          </Link>
        ) : null
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-lavender-100 text-base font-medium text-brand">{initials(name)}</span>
        <div className="grid min-w-0 flex-1 gap-1">
          <p className="text-base font-semibold text-ink">{name}</p>
          {limit?.level ? <LevelPill level={limit.level} /> : null}
        </div>
        {c ? <StatusPill status={identityPill(c.identity.status)} /> : null}
      </div>
      <div className="mt-4 rounded-2xl bg-brand px-5 py-6 text-white">
        <p className="text-xs">Borrowing limit</p>
        <p className="mt-3 break-words text-2xl font-semibold sm:text-[28px]">{limit ? fullMoney(limit.limit, limit.currency) : "—"}</p>
        {limit?.next_limit ? <p className="mt-2 text-xs text-[#e0deff]">Next level: {fullMoney(limit.next_limit, limit.currency)}</p> : null}
      </div>
      {c ? (
        <dl className="mt-6 grid gap-4 border-b border-[#e7e5ed] pb-5 text-sm">
          {(
            [
              ["Phone number", phoneText(c.mobile_money_number ?? c.sign_in_phone)],
              ["Email", c.email ?? "—"],
              ["NIN", c.identity.nin_masked ?? "—"],
              ["Joined", dayText(c.created_at)],
              ["Last sign-in", dayText(c.last_sign_in_at)],
              ["Invite code", c.invite_code ?? "—"],
              ["Referred by", c.referral_code_used ?? "—"],
            ] as [string, string][]
          ).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4">
              <dt className="text-ink-2">{k}</dt>
              <dd className="text-right text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <Skeleton className="mt-6 h-32 w-full" />
      )}
      <h3 className="mt-6 text-base font-semibold text-ink">Loans</h3>
      <ul className="mt-3 grid gap-2">
        {loans?.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-canvas px-3 py-2.5 text-sm">
            <span className="text-ink">
              {fullMoney(l.principal, l.currency)} · {dayText(l.accepted_at)}
            </span>
            <StatusPill status={loanPill(l)} />
          </li>
        ))}
        {loans?.length === 0 ? <li className="text-sm text-ink-2">No loans yet.</li> : null}
      </ul>
    </Drawer>
  );
}
