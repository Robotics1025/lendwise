"use client";

import { useState } from "react";

import { StatusBadge } from "@/components/app/StatusBadge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { slaState } from "@/lib/sla";
import { cn } from "@/lib/utils";

/** "Sarah Namutebi" → "SN"; nothing usable → "?". */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const first = words[0]![0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1]![0] ?? "") : "";
  return `${first}${last}`.toUpperCase() || "?";
}

export const AVATAR_LABEL = "Profile photo (chosen by borrower, not verified)";

/** Where the console reads a borrower's profile photo; the version busts the browser cache. */
export function avatarUrl(accountId: string, version?: number): string {
  const base = `/api/customers/${encodeURIComponent(accountId)}/avatar`;
  return version === undefined ? base : `${base}?v=${version}`;
}

/**
 * A person's initials in a mint circle (decorative: the name is always next to it). With an
 * `accountId`, the borrower's chosen profile photo (ADR 0021) is shown over the initials when
 * it loads; `avatarVersion` null means there is none, undefined means "not known, try". Never
 * ID evidence, so it is never used in the identity review.
 */
export function PersonAvatar({
  name,
  size = "default",
  className,
  accountId,
  avatarVersion,
}: {
  name: string | null | undefined;
  size?: "sm" | "default" | "lg" | "xl";
  className?: string;
  accountId?: string;
  avatarVersion?: number | null;
}) {
  const src = accountId && avatarVersion !== null ? avatarUrl(accountId, avatarVersion) : null;
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = src !== null && failed !== src;
  return (
    <Avatar aria-hidden="true" size={size === "xl" ? "lg" : size} className={cn(size === "xl" && "size-14", className)}>
      <AvatarFallback className={cn("bg-accent font-semibold text-accent-foreground", size === "xl" && "text-lg")}>{initialsOf(name)}</AvatarFallback>
      {showImage ? (
        // A plain <img>: shown over the initials, removed if it cannot load (no photo, no access).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          title={AVATAR_LABEL}
          data-testid="person-avatar-photo"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(src)}
          className="absolute inset-0 size-full rounded-full object-cover"
        />
      ) : null}
    </Avatar>
  );
}

/**
 * How long an open application has left before it is waiting too long: "Due in 9h" (grey),
 * "Due in 3h" (amber), "Waiting too long · 2h" (red). Decided applications show nothing.
 */
export function WaitBadge({ dueAt, now }: { dueAt: string; now: Date }) {
  const sla = slaState(dueAt, now);
  if (!sla) return null;
  const tone = sla.tone === "danger" ? "danger" : sla.tone === "warning" ? "warning" : "neutral";
  const label = sla.tone === "danger" ? sla.label.replace(/^Overdue /, "Waiting too long · ") : sla.label;
  return <StatusBadge tone={tone} label={label} />;
}

/** True when an open application is past its deadline ("waiting too long"). */
export function isWaitingTooLong(dueAt: string, now: Date): boolean {
  return slaState(dueAt, now)?.tone === "danger";
}
