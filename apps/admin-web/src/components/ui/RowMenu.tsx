"use client";

import { usePopover } from "@/components/shell/usePopover";

import { Icon, type IconName } from "./Icon";

/** Figma "Table / Anchored row actions": the ••• button and its menu. */
export function RowMenu({ label, items }: { label: string; items: { label: string; icon: IconName; onSelect: () => void }[] }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <div ref={ref} className="relative inline-block">
      <button type="button" aria-label={`Actions for ${label}`} aria-expanded={open} onClick={() => setOpen(!open)} className="flex size-9 items-center justify-center rounded-lg hover:bg-canvas">
        <Icon name="more" className="size-5 text-ink" />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-10 z-30 w-[232px] rounded-2xl border border-[#e7e5ed] bg-surface p-2 shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
          {items.map((i) => (
            <button
              key={i.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                i.onSelect();
              }}
              className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm text-ink hover:bg-canvas"
            >
              <Icon name={i.icon} className="size-5" />
              {i.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
