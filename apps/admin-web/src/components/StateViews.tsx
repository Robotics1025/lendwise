"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import type { ApiFailure } from "@/lib/client-api";

import { Icon, type IconName } from "./Icon";

/** Skeleton rows while something loads; announced once to screen readers. */
export function LoadingState({ label = "Loading…", rows = 4 }: { label?: string; rows?: number }) {
  return (
    <div role="status" className="space-y-3" data-testid="loading">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden="true" className="skeleton h-12 w-full" />
      ))}
    </div>
  );
}

export function EmptyState({ icon = "inbox", title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-text-muted/40 bg-surface px-6 py-12 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-mint-wash text-brand-green-text">
        <Icon name={icon} size={24} />
      </span>
      <h2 className="text-lg font-semibold">{title}</h2>
      {children ? <div className="max-w-md text-sm text-text-muted">{children}</div> : null}
    </div>
  );
}

/** What went wrong, in staff language, with Retry (or Sign in again for an ended session). */
export function ErrorState({ error, onRetry, title = "Couldn't load this" }: { error: ApiFailure; onRetry?: () => void; title?: string }) {
  const pathname = usePathname() ?? "/";
  const signedOut = error.status === 401;
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-card border border-danger/40 bg-danger-wash p-4 sm:p-5">
      <p className="flex items-center gap-2 font-semibold text-text">
        <Icon name="circle-alert" size={20} className="text-danger" />
        {title}
      </p>
      <p className="text-sm text-text">
        {error.message}
        {error.detail && error.status < 500 && error.status !== 401 ? ` (${error.detail})` : ""}
      </p>
      {signedOut ? (
        <Link href={`/signin?next=${encodeURIComponent(pathname)}`} className="btn-primary btn-sm">
          Sign in again
        </Link>
      ) : onRetry && error.status !== 403 && error.status !== 404 ? (
        <button type="button" className="btn-secondary btn-sm" onClick={onRetry}>
          <Icon name="refresh-cw" size={16} />
          Retry
        </button>
      ) : null}
    </div>
  );
}

/** Rendered by a page when the signed-in role cannot use it (the backend would answer 403). */
export function NoAccess({ area }: { area: string }) {
  return (
    <div className="mx-auto max-w-lg py-10">
      <h1 className="sr-only">{area}</h1>
      <EmptyState icon="lock" title={`${area} isn't available for your role`}>
        Ask an admin if you need access. Your roles are listed in the account menu.
      </EmptyState>
    </div>
  );
}

export function PageHeader({ title, lead, actions, eyebrow }: { title: ReactNode; lead?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-1">{eyebrow}</div> : null}
        <h1 className="page-title break-words">{title}</h1>
        {lead ? <p className="page-lead">{lead}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}
