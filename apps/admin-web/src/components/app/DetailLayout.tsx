"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export interface DetailTab {
  value: string;
  label: string;
  /** Shown after the label, e.g. the number of payments. */
  count?: number;
  content: ReactNode;
}

/**
 * The one layout for a record (an application, a loan, a customer):
 *
 *   ← Back to Applications
 *   Title  [status]                         [secondary] [primary]
 *   meta line
 *   [Overview] [Payments 4] [History]
 *   cards…
 *
 * Without `tabs`, `children` render under the header. Put each group of facts in a DetailCard;
 * use DetailList inside for label/value pairs.
 */
export function DetailLayout({
  back,
  title,
  status,
  meta,
  actions,
  tabs,
  defaultTab,
  tab,
  onTabChange,
  children,
}: {
  back?: { href: string; label: string };
  title: ReactNode;
  status?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  tabs?: DetailTab[];
  defaultTab?: string;
  /** Control the tab (e.g. from `?tab=`); otherwise the first tab opens. */
  tab?: string;
  onTabChange?: (value: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <header className="grid gap-3">
        {back ? (
          <Button asChild variant="ghost" size="sm" className="-ml-2 justify-self-start text-muted-foreground">
            <Link href={back.href}>
              <ArrowLeft aria-hidden="true" />
              {back.label}
            </Link>
          </Button>
        ) : null}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
              {status}
            </div>
            {meta ? <div className="mt-1.5 text-sm text-muted-foreground">{meta}</div> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      </header>
      {tabs?.length ? (
        <Tabs value={tab} defaultValue={tab === undefined ? (defaultTab ?? tabs[0].value) : undefined} onValueChange={onTabChange} className="min-w-0 gap-6">
          <TabsList className="max-w-full justify-start overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
            {tabs.map((t) => (
              <TabsTrigger key={t.value} value={t.value} className="px-3">
                {t.label}
                {t.count !== undefined ? <span className="ml-1 rounded-full bg-foreground/10 px-1.5 text-xs tabular-nums text-foreground">{t.count}</span> : null}
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map((t) => (
            <TabsContent key={t.value} value={t.value} className="grid gap-6">
              {t.content}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        children
      )}
    </div>
  );
}

/** A titled card on a detail page. `action` sits top right (one small button or link). */
export function DetailCard({ title, description, action, children, className }: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("gap-4 py-5 [--card-spacing:--spacing(5)]", className)}>
      <CardHeader>
        <CardTitle className="text-base font-semibold">
          <h2>{title}</h2>
        </CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Label/value pairs in two columns from 640 px (a real <dl>). */
export function DetailList({ items, className }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-4 sm:grid-cols-2", className)}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-sm text-muted-foreground">{item.label}</dt>
          <dd className="mt-0.5 break-words text-sm font-medium text-foreground">{item.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
