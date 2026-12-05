"use client";

import { useState } from "react";

import { cn } from "@/lib/utils";

import { displayName, initials, useMe } from "./MeContext";

/** The signed-in staff member's photo, or their initials when there is none (ADR 0036). */
export function MyPhoto({ size, className }: { size: number; className?: string }) {
  const me = useMe();
  const [broken, setBroken] = useState(false);
  const name = displayName(me);
  const box = cn("flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-lavender-100 font-semibold text-brand", className);
  if (me.avatar_version && !broken) {
    return (
      <span className={box} style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- private, session-scoped image */}
        <img src={`/api/me/avatar?v=${me.avatar_version}`} alt="" width={size} height={size} className="size-full object-cover" onError={() => setBroken(true)} />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={box} style={{ width: size, height: size, fontSize: Math.round(size * 0.32) }}>
      {initials(name)}
    </span>
  );
}
