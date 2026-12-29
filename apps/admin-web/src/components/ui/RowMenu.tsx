"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Icon, type IconName } from "./Icon";

const MENU_WIDTH = 232;
const GAP = 4;
const MARGIN = 8;

interface MenuPos {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** Figma "Table / Anchored row actions": the ••• button and its menu. */
export function RowMenu({ label, items }: { label: string; items: { label: string; icon: IconName; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<MenuPos | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onClose = () => setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onClose, true);
    window.addEventListener("resize", onClose);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onClose, true);
      window.removeEventListener("resize", onClose);
    };
  }, [open]);

  function toggle() {
    if (open) {
      setOpen(false);
      return;
    }
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const width = Math.min(MENU_WIDTH, window.innerWidth - MARGIN * 2);
    const left = Math.max(MARGIN, Math.min(rect.right - width, window.innerWidth - width - MARGIN));
    const estHeight = items.length * 40 + 16;
    const spaceBelow = window.innerHeight - rect.bottom - MARGIN - GAP;
    const spaceAbove = rect.top - MARGIN - GAP;
    const flipUp = spaceBelow < estHeight && spaceAbove > spaceBelow;
    setPos(
      flipUp
        ? { left, width, bottom: Math.max(MARGIN, window.innerHeight - rect.top + GAP), maxHeight: Math.max(120, spaceAbove) }
        : { left, width, top: Math.max(MARGIN, rect.bottom + GAP), maxHeight: Math.max(120, spaceBelow) },
    );
    setOpen(true);
  }

  return (
    <div className="relative inline-block">
      <button
        ref={triggerRef}
        type="button"
        aria-label={`Actions for ${label}`}
        aria-expanded={open}
        onClick={toggle}
        className="flex size-9 items-center justify-center rounded-lg hover:bg-canvas"
      >
        <Icon name="more" className="size-5 text-ink" />
      </button>
      {open && pos
        ? createPortal(
            <div
              ref={menuRef}
              role="menu"
              onClick={(e) => e.stopPropagation()}
              style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
              className="fixed z-50 overflow-y-auto rounded-2xl border border-[#e7e5ed] bg-surface p-2 shadow-[0_8px_24px_rgba(0,0,0,0.12)]"
            >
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
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
