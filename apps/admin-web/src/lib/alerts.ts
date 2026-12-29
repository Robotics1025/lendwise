"use client";

/**
 * SweetAlert2 popups and toasts in the LendWise look. Loaded on first use so it never runs on the
 * server and stays out of the first page load.
 */
type Kind = "success" | "error" | "warning" | "info";

const load = () => import("sweetalert2").then((m) => m.default);

const popupClass = {
  popup: "!rounded-3xl !p-5 sm:!p-8 !font-sans",
  title: "!text-2xl !font-semibold !text-ink",
  htmlContainer: "!text-sm !text-ink-2",
  actions: "!mt-6 !gap-3",
  confirmButton: "h-12 min-w-[120px] rounded-xl bg-brand px-6 text-sm font-medium text-white hover:bg-brand-hover sm:min-w-[140px]",
  cancelButton: "h-12 min-w-[120px] rounded-xl border border-line bg-surface px-6 text-sm font-medium text-ink hover:bg-canvas sm:min-w-[140px]",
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

type Motion = "send" | "spin";
const MOTION_HTML: Record<Motion, string> = {
  send: '<span class="lw-fly" aria-hidden="true"><span class="lw-fly-plane"></span><span class="lw-fly-trail"></span></span>',
  spin: '<span class="lw-orbit" aria-hidden="true"><span></span></span>',
};

/**
 * Shows an animated "working" popup while `task` runs (a flying paper plane for messages, a
 * spinner otherwise), held for at least ~0.9 s so it reads as feedback rather than a flash.
 * On success the caller's alertDone/toast replaces it with the animated tick; on failure it
 * closes so the form can show the error.
 */
export async function working<T extends { ok: boolean }>(title: string, task: () => Promise<T>, motion: Motion = "spin"): Promise<T> {
  const Swal = await load();
  void Swal.fire({
    title,
    html: `${MOTION_HTML[motion]}<p class="lw-working-note">Please wait…</p>`,
    showConfirmButton: false,
    allowOutsideClick: false,
    allowEscapeKey: false,
    buttonsStyling: false,
    customClass: { ...popupClass, title: "!text-xl !font-semibold !text-ink !pt-2" },
  });
  const started = Date.now();
  let result: T;
  try {
    result = await task();
  } catch (error) {
    Swal.close();
    throw error;
  }
  const wait = 900 - (Date.now() - started);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  if (!result.ok) Swal.close();
  return result;
}
