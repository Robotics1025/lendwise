"use client";

import { Loader2 } from "lucide-react";
import { useRef, type ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/**
 * The one way to confirm an action (shadcn AlertDialog: focus is trapped, Escape and Cancel close
 * it, focus returns to the button that opened it).
 *
 * - Name the action in the title and on the button: "Send the money again?" / "Send again".
 * - `onConfirm` may be async; the dialog stays open with a spinner until it settles, so the
 *   caller closes it (`onOpenChange(false)`) on success and can show an error inside on failure.
 * - `destructive` colours the button for actions that cannot be undone.
 * - Focus goes back to whatever opened it, even when the dialog is opened from state.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
  busy = false,
  confirmDisabled = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  // Remember what had focus as the dialog opens (read during render, before Radix moves focus).
  const returnTo = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current && typeof document !== "undefined") returnTo.current = document.activeElement as HTMLElement | null;
  wasOpen.current = open;
  return (
    <AlertDialog open={open} onOpenChange={(next) => (busy ? undefined : onOpenChange(next))}>
      <AlertDialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(event) => {
          if (returnTo.current?.isConnected) {
            event.preventDefault();
            returnTo.current.focus();
          }
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle className="text-lg font-semibold">{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {children ? <div className="grid gap-3 text-sm">{children}</div> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{cancelLabel}</AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            className={destructive ? "bg-destructive text-white hover:bg-destructive/90 dark:text-brand-navy" : undefined}
            disabled={busy || confirmDisabled}
            aria-busy={busy || undefined}
            onClick={() => void onConfirm()}
          >
            {busy ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
