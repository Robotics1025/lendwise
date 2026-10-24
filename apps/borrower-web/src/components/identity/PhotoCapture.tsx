"use client";

import { forwardRef, useEffect, useId, useImperativeHandle, useRef, useState } from "react";

import type { IdentityDocumentKind, IdentityView } from "@/lib/api-types";
import { uploadIdentityDocument } from "@/lib/client-api";
import { DOCUMENT_LABEL } from "@/lib/identity";
import { prepareImage, UPLOAD_ERROR_TEXT } from "@/lib/image";

import { Icon } from "../Icon";

type State =
  | { kind: "idle" }
  | { kind: "preparing" }
  | { kind: "uploading"; percent: number }
  | { kind: "done" }
  | { kind: "error"; message: string };

export interface PhotoCaptureHandle {
  focus: () => void;
}

interface PhotoCaptureProps {
  kind: IdentityDocumentKind;
  hint: string;
  /** When this kind was last accepted by the backend (from IdentityView.documents). */
  uploadedAt: string | null;
  /** Error from outside, e.g. "add this photo" when submitting without it. */
  externalError?: string | null;
  disabled?: boolean;
  onUploaded: (view: IdentityView) => void;
  onBusyChange?: (busy: boolean) => void;
}

/**
 * One ID photo: opens the phone camera (rear for the card, front for the selfie), shows a preview
 * with a retake option and upload progress. Photos are downscaled in the browser before upload.
 */
export const PhotoCapture = forwardRef<PhotoCaptureHandle, PhotoCaptureProps>(function PhotoCapture(
  { kind, hint, uploadedAt, externalError, disabled, onUploaded, onBusyChange },
  ref,
) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const [preview, setPreview] = useState<string | null>(null);
  const label = DOCUMENT_LABEL[kind];
  const isSelfie = kind === "selfie";

  useImperativeHandle(ref, () => ({ focus: () => inputRef.current?.focus() }), []);

  // Release the preview's object URL when it changes or the component goes away.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const busy = state.kind === "preparing" || state.kind === "uploading";
  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Clear the input so choosing the same file again still fires a change (retake).
    event.target.value = "";
    if (!file) return;
    setState({ kind: "preparing" });
    const prepared = await prepareImage(file);
    if (!prepared.ok) {
      setState({ kind: "error", message: UPLOAD_ERROR_TEXT[prepared.error]! });
      return;
    }
    setPreview(typeof URL.createObjectURL === "function" ? URL.createObjectURL(prepared.blob) : null);
    setState({ kind: "uploading", percent: 0 });
    const result = await uploadIdentityDocument(kind, prepared.blob, prepared.filename, {
      onProgress: (percent) => setState({ kind: "uploading", percent }),
    }).catch(() => null);
    if (result?.ok) {
      setState({ kind: "done" });
      onUploaded(result.data);
      return;
    }
    const message = result
      ? (UPLOAD_ERROR_TEXT[result.code] ?? result.message)
      : "The upload was interrupted. Please try again.";
    setState({ kind: "error", message });
  }

  const uploaded = state.kind === "done" || (state.kind === "idle" && uploadedAt !== null);
  const error = state.kind === "error" ? state.message : (externalError ?? null);
  const describedBy = [`${id}-hint`, error ? `${id}-error` : null].filter(Boolean).join(" ");
  // Screen readers hear the start and end of an upload, not every percent.
  const status =
    state.kind === "preparing"
      ? "Preparing photo…"
      : state.kind === "uploading"
        ? "Uploading…"
        : uploaded
          ? "Uploaded"
          : "";

  return (
    <div className="rounded-card border border-line bg-surface p-4" data-testid={`photo-${kind}`}>
      <div className="flex items-start gap-4">
        <div
          className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-button bg-surface-raised text-text-muted ring-1 ring-line ${
            isSelfie ? "size-20 rounded-full" : "h-20 w-28"
          }`}
        >
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
            <img src={preview} alt={`Preview of ${label.toLowerCase()}`} className="size-full object-cover" />
          ) : uploaded ? (
            <Icon name="circle-check" size={30} className="text-brand-green-text" />
          ) : (
            <Icon name={isSelfie ? "scan-face" : "id-card"} size={30} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{label}</p>
          <p id={`${id}-hint`} className="mt-0.5 text-sm text-text-muted">
            {hint}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-brand-green-text">
            {uploaded ? <Icon name="check" size={16} /> : null}
            <span aria-live="polite">{status}</span>
            {state.kind === "uploading" ? <span className="tabular-nums" aria-hidden="true">{state.percent}%</span> : null}
          </p>
        </div>
      </div>

      {state.kind === "uploading" ? (
        <progress
          className="mt-3 h-2 w-full overflow-hidden rounded-full accent-[var(--color-brand-mint)]"
          max={100}
          value={state.percent}
          aria-label={`Uploading ${label.toLowerCase()}`}
        />
      ) : null}

      {error ? (
        <p id={`${id}-error`} className="mt-3 flex items-start gap-1.5 text-sm text-danger">
          <Icon name="circle-alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : null}

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          ref={inputRef}
          id={`${id}-input`}
          type="file"
          accept="image/*"
          capture={isSelfie ? "user" : "environment"}
          className="peer sr-only"
          aria-label={`${label}: ${uploaded ? "retake" : "take"} photo`}
          aria-describedby={describedBy}
          aria-invalid={error ? true : undefined}
          disabled={disabled || busy}
          onChange={(e) => void onFile(e)}
        />
        <label
          htmlFor={`${id}-input`}
          aria-hidden="true"
          className={`btn w-full rounded-button border peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)] peer-disabled:cursor-not-allowed peer-disabled:opacity-60 sm:w-auto ${
            uploaded ? "border-text-muted bg-surface text-text hover:bg-surface-raised" : "border-transparent bg-brand-mint text-brand-navy hover:bg-brand-mint-hover"
          }`}
        >
          <Icon name={uploaded ? "rotate-ccw" : "camera"} size={20} />
          {uploaded ? "Retake" : isSelfie ? "Take a selfie" : "Take photo"}
        </label>
        {isSelfie ? null : (
          <>
            {/* Same flow without `capture`, for a photo already on the phone. */}
            <input
              id={`${id}-saved`}
              type="file"
              accept="image/*"
              className="peer/saved sr-only"
              aria-label={`${label}: choose a saved photo`}
              aria-describedby={describedBy}
              disabled={disabled || busy}
              onChange={(e) => void onFile(e)}
            />
            <label
              htmlFor={`${id}-saved`}
              aria-hidden="true"
              className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-button px-3 text-sm font-semibold text-brand-green-text underline underline-offset-2 hover:no-underline peer-focus-visible/saved:outline-3 peer-focus-visible/saved:outline-offset-2 peer-focus-visible/saved:outline-[var(--focus)] peer-disabled/saved:cursor-not-allowed peer-disabled/saved:opacity-60"
            >
              <Icon name="image" size={18} />
              Choose a saved photo
            </label>
          </>
        )}
      </div>
    </div>
  );
});
