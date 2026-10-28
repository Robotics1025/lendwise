"use client";

import { useRef, type ReactNode } from "react";

import { Modal } from "./Modal";

interface Props {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  confirmTone?: "primary" | "danger";
  /** Block confirmation (e.g. a maker-checker violation); "Go back" always works. */
  confirmDisabled?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Confirmation for audited or irreversible actions. Focus starts on the safe action ("Go back"),
 * is trapped inside, Esc cancels and focus returns to the opener.
 */
export function ConfirmDialog({ open, title, children, confirmLabel, confirmTone = "primary", confirmDisabled, busy, onConfirm, onCancel }: Props) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      initialFocus={cancelRef}
      footer={
        <>
          <button ref={cancelRef} type="button" onClick={onCancel} className="btn-secondary">
            Go back
          </button>
          <button type="button" onClick={onConfirm} disabled={confirmDisabled || busy} className={confirmTone === "danger" ? "btn-danger" : "btn-primary"}>
            {busy ? "Working…" : confirmLabel}
          </button>
        </>
      }
    >
      {children}
    </Modal>
  );
}
