"use client";

import { toast } from "sonner";

import type { ApiFailure } from "@/lib/client-api";

/**
 * Toasts for the result of an action (the <Toaster /> lives in the root layout). Use the action's
 * own verb: the "Approve" button ends in "Application approved". Toasts never carry the only copy
 * of an error that needs fixing in a form: show that next to the field too.
 */
export const notify = {
  success(title: string, description?: string) {
    toast.success(title, { description });
  },
  info(title: string, description?: string) {
    toast.info(title, { description });
  },
  /** An action failed. Pass the ApiFailure to show its message as the description. */
  error(title: string, failure?: ApiFailure | string) {
    toast.error(title, { description: typeof failure === "string" ? failure : failure?.message, duration: 8000 });
  },
};
