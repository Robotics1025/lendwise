"use client";

/**
 * SweetAlert2 popups and toasts in the LendWise look. Loaded on first use so it never runs on the
 * server and stays out of the first page load.
 */
type Kind = "success" | "error" | "warning" | "info";

const load = () => import("sweetalert2").then((m) => m.default);

const popupClass = {
  popup: "!rounded-3xl !p-8 !font-sans",
  title: "!text-2xl !font-semibold !text-ink",
  htmlContainer: "!text-sm !text-ink-2",
  actions: "!mt-6 !gap-3",
  confirmButton: "h-12 min-w-[140px] rounded-xl bg-brand px-6 text-sm font-medium text-white hover:bg-brand-hover",
  cancelButton: "h-12 min-w-[140px] rounded-xl border border-line bg-surface px-6 text-sm font-medium text-ink hover:bg-canvas",
};

/** A centred message after something important finished, such as an approval. */
export async function alertDone(title: string, text?: string, kind: Kind = "success") {
  const Swal = await load();
  await Swal.fire({ icon: kind, title, text, confirmButtonText: "Done", buttonsStyling: false, customClass: popupClass, iconColor: kind === "success" ? "#1f9254" : undefined });
}

/** A small message in the top-right corner that goes away by itself. */
export async function toast(title: string, kind: Kind = "success") {
  const Swal = await load();
  await Swal.fire({
    toast: true,
    position: "top-end",
    icon: kind,
    title,
    showConfirmButton: false,
    timer: 3500,
    timerProgressBar: true,
    customClass: { popup: "!rounded-2xl !font-sans !shadow-[0_8px_24px_rgba(0,0,0,0.12)]", title: "!text-sm !font-medium !text-ink" },
    didOpen: (el) => {
      el.addEventListener("mouseenter", Swal.stopTimer);
      el.addEventListener("mouseleave", Swal.resumeTimer);
    },
  });
}

/** Asks before an action that reaches outside the console, such as texting a customer. */
export async function confirmAction(title: string, text: string, confirmButtonText: string): Promise<boolean> {
  const Swal = await load();
  const r = await Swal.fire({
    icon: "question",
    title,
    text,
    showCancelButton: true,
    confirmButtonText,
    cancelButtonText: "Cancel",
    reverseButtons: true,
    buttonsStyling: false,
    customClass: popupClass,
    iconColor: "#5954ff",
  });
  return r.isConfirmed;
}
