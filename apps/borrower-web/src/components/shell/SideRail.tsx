"use client";

/* eslint-disable @next/next/no-img-element -- static brand mark */
import Link from "next/link";
import { usePathname } from "next/navigation";

import { BRAND } from "@/content/brand";

import { Icon } from "../Icon";
import { SignOutButton } from "../SignOutButton";
import { RAIL_ITEMS, isActive } from "./nav";

/** Desktop navigation (1024 px and up) from the Figma "Lend System overview" sidebar. */
export function SideRail() {
  const pathname = usePathname() ?? "/";
  return (
    <aside className="on-dark hidden w-[214px] shrink-0 text-white lg:block">
      <div className="sticky top-0 flex h-dvh flex-col gap-[26px] overflow-y-auto px-[18px] pt-[43px] pb-[34px]">
        <Link href="/" aria-label={`${BRAND.name} home`} className="flex items-center gap-[10px] rounded-button pl-[11px]">
          <img src="/auth/brand-mark.svg" alt="" width={35} height={35} className="size-[35px]" />
          <span className="text-[22px] font-bold text-[#22d172]">{BRAND.name}</span>
        </Link>
        <nav aria-label="Main" data-testid="side-rail">
          <ul className="flex flex-col gap-[7px]">
            {RAIL_ITEMS.map((item) => {
              const active = isActive(item, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex h-[46px] items-center gap-[13px] rounded-[9px] px-[12px] text-[14px] transition-colors duration-150 motion-reduce:transition-none ${
                      active
                        ? "bg-[#205747] font-bold text-[#7fe5a8] dark:bg-[#214b3e]"
                        : "text-[#dfe3e6] hover:bg-white/6"
                    }`}
                  >
                    <Icon name={item.icon} size={22} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="mt-auto flex flex-col gap-[13px] rounded-[10px] bg-[#253f54] p-[12px]">
          <p className="flex items-center gap-[10px] text-[14px] font-bold text-[#dfe3e6]">
            <Icon name="headset" size={22} />
            Need help?
          </p>
          <p className="text-[12px] leading-[1.6] text-[#b8c0c7]">Our support team is ready to assist you.</p>
          <Link
            href="/help"
            className="flex h-[38px] items-center justify-center rounded-[5px] bg-[#22d172] text-[13px] font-bold text-[#143a2a] hover:bg-brand-mint-hover"
          >
            Contact Support
          </Link>
        </div>
        <SignOutButton
          label="Log out"
          className="flex min-h-11 items-center gap-[13px] rounded-[9px] pl-[12px] text-[14px] text-[#dfe3e6] hover:bg-white/6"
        />
      </div>
    </aside>
  );
}
