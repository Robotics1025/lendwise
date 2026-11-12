import Image from "next/image";

import { cn } from "@/lib/utils";

const NAVY = "/brand/lendwise_light_transparent.svg";
const GREEN = "/brand/lendwise_dark_transparent.svg";

/**
 * The LendWise logo mark (public/brand, copied from mobileapp/assets/brand).
 *
 * - `tone="green"` for navy surfaces (sidebar, sign-in brand panel);
 * - `tone="navy"` for light surfaces;
 * - `tone="auto"` (default) follows the theme: navy in light, green in dark.
 *
 * Decorative: the brand name always sits next to it as text. The artwork has wide margins, so it
 * is scaled up inside a clipped box to fill `className`'s size.
 */
export function BrandMark({ className, tone = "auto" }: { className?: string; tone?: "auto" | "navy" | "green" }) {
  const mark = (src: string, extra?: string) => <Image src={src} alt="" width={64} height={64} unoptimized className={cn("size-full scale-[1.4] object-contain", extra)} />;
  return (
    <span aria-hidden="true" className={cn("inline-flex size-7 shrink-0 items-center justify-center overflow-hidden", className)}>
      {tone === "navy" ? mark(NAVY) : tone === "green" ? mark(GREEN) : (
        <>
          {mark(NAVY, "dark:hidden")}
          {mark(GREEN, "hidden dark:block")}
        </>
      )}
    </span>
  );
}
