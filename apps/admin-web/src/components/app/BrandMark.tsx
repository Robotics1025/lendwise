import Image from "next/image";

import { cn } from "@/lib/utils";

const ICON = "/brand/lendwise-app-icon.png";

/**
 * The LendWise logo: the same purple-and-yellow icon the borrower app uses
 * (public/brand, copied from app/assets/brand/app_icon_512.png), in a rounded square.
 *
 * Decorative: the brand name always sits next to it as text. `tone` is kept for older callers;
 * the icon reads on light and dark surfaces alike.
 */
export function BrandMark({ className }: { className?: string; tone?: "auto" | "navy" | "green" }) {
  return (
    <span aria-hidden="true" className={cn("inline-flex size-7 shrink-0 overflow-hidden rounded-[28%] shadow-primary-glow", className)}>
      <Image src={ICON} alt="" width={64} height={64} unoptimized className="size-full object-cover" />
    </span>
  );
}
