"use client";
/* eslint-disable @next/next/no-img-element -- local object URL previews */

import { useEffect, useId, useRef, useState } from "react";

import type { IdentityDocumentKind, IdentityView } from "@/lib/api-types";
import { uploadIdentityDocument } from "@/lib/client-api";
import { MAX_UPLOAD_BYTES, prepareImage, UPLOAD_ERROR_TEXT } from "@/lib/image";

import { Icon } from "../Icon";

/** Label, control, optional note under the label (`hint`) or under the control (`note`), error. */
export function Field({
  id,
  label,
  hint,
  note,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  note?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[8px]">
      <label htmlFor={id} className="onb-label">
        {label}
      </label>
      {hint ? (
        <p id={`${id}-hint`} className="onb-note">
          {hint}
        </p>
      ) : null}
      {children}
      {note ? (
        <p id={`${id}-note`} className="onb-note">
          {note}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-[13px] text-danger">
          <Icon name="circle-alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** aria-describedby for a Field's control. */
export function describedBy(id: string, parts: { hint?: unknown; note?: unknown; error?: unknown }): string | undefined {
  const ids = [parts.hint ? `${id}-hint` : null, parts.note ? `${id}-note` : null, parts.error ? `${id}-error` : null];
  return ids.filter(Boolean).join(" ") || undefined;
}

type UploadState =
  | { kind: "idle" }
  | { kind: "working"; percent: number | null }
  | { kind: "done"; name: string }
  | { kind: "error"; message: string };

/** Images are downscaled in the browser; a PDF (income evidence only) is sent as it is. */
async function upload(
  kind: IdentityDocumentKind,
  file: File,
  onProgress: (percent: number) => void,
): Promise<{ ok: true; view: IdentityView } | { ok: false; message: string }> {
  let blob: Blob = file;
  let filename = file.name;
  if (file.type === "application/pdf") {
    if (file.size > MAX_UPLOAD_BYTES) return { ok: false, message: "This file is larger than 5 MB. Choose a smaller one." };
  } else {
    const prepared = await prepareImage(file);
    if (!prepared.ok) return { ok: false, message: UPLOAD_ERROR_TEXT[prepared.error]! };
    blob = prepared.blob;
    filename = prepared.filename;
  }
  const result = await uploadIdentityDocument(kind, blob, filename, { onProgress }).catch(() => null);
  if (result?.ok) return { ok: true, view: result.data };
  return {
    ok: false,
    message: result ? (UPLOAD_ERROR_TEXT[result.code] ?? result.message) : "The upload was interrupted. Please try again.",
  };
}

function useUpload(kind: IdentityDocumentKind, onUploaded: (view: IdentityView, name: string) => void) {
  const [state, setState] = useState<UploadState>({ kind: "idle" });
  async function send(file: File | undefined) {
    if (!file) return;
    setState({ kind: "working", percent: null });
    const result = await upload(kind, file, (percent) => setState({ kind: "working", percent }));
    if (result.ok) {
      setState({ kind: "done", name: file.name });
      onUploaded(result.view, file.name);
    } else {
      setState({ kind: "error", message: result.message });
    }
  }
  return { state, send };
}

/** The design's dashed "Click to upload or drag and drop" box for one document. */
export function DropZone({
  kind,
  title,
  caption,
  formats,
  accept,
  uploadedName,
  externalError,
  height = 156,
  onUploaded,
}: {
  kind: IdentityDocumentKind;
  title: string;
  caption: string;
  formats: string;
  accept: string;
  /** File name (or "Uploaded") when the backend already has this document. */
  uploadedName: string | null;
  externalError?: string | null;
  height?: number;
  onUploaded: (view: IdentityView, name: string) => void;
}) {
  const id = useId();
  const { state, send } = useUpload(kind, onUploaded);
  const [over, setOver] = useState(false);
  const busy = state.kind === "working";
  const doneName = state.kind === "done" ? state.name : state.kind === "idle" ? uploadedName : null;
  const error = state.kind === "error" ? state.message : (externalError ?? null);

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-[10px]" data-testid={`upload-${kind}`}>
      <p className="text-[14px] leading-[22px] font-semibold">{title}</p>
      <p id={`${id}-caption`} className="onb-note">
        {caption}
      </p>
      <input
        id={id}
        type="file"
        accept={accept}
        className="peer sr-only"
        disabled={busy}
        aria-label={title}
        aria-describedby={[`${id}-caption`, error ? `${id}-error` : null].filter(Boolean).join(" ")}
        aria-invalid={error ? true : undefined}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void send(file);
        }}
      />
      <label
        htmlFor={id}
        style={{ minHeight: height }}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          if (!busy) void send(event.dataTransfer.files[0]);
        }}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-[12px] border-[1.5px] border-dashed bg-[var(--onb-drop)] px-4 pt-[20px] pb-[24px] text-center transition-colors duration-150 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)] peer-disabled:cursor-progress motion-reduce:transition-none ${
          error ? "border-danger" : over ? "border-[#22d172]" : "border-[var(--onb-drop-line)]"
        }`}
      >
        <span className="flex size-[53px] items-center justify-center rounded-full border border-[rgba(34,34,34,0.2)] bg-[#ebebeb] text-[#22d172] shadow-[0px_1px_1px_rgba(0,0,0,0.05)]">
          <Icon name={doneName ? "check" : "cloud-upload"} size={26} />
        </span>
        <span className="mt-[8px] pb-[8px] text-[14px] leading-[20px] font-medium">
          {busy
            ? state.percent === null
              ? "Preparing…"
              : `Uploading… ${state.percent}%`
            : doneName
              ? `${doneName} · Replace`
              : "Click to upload or drag and drop"}
        </span>
        <span className="text-[12px] leading-[16px] text-[var(--onb-drop-note)]">{formats}</span>
      </label>
      <p className="sr-only" aria-live="polite">
        {busy ? "Uploading" : doneName ? `${title}: uploaded` : ""}
      </p>
      {error ? (
        <p id={`${id}-error`} className="flex items-start gap-1.5 text-[13px] text-danger">
          <Icon name="circle-alert" size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The design's round "Upload" profile picture, with the instructions beside it. */
export function ProfilePhoto({
  preview,
  uploaded,
  onUploaded,
}: {
  preview: string | null;
  uploaded: boolean;
  onUploaded: (view: IdentityView, preview: string) => void;
}) {
  const id = useId();
  const latest = useRef<File | null>(null);
  const { state, send } = useUpload("profile_photo", (view) => {
    const file = latest.current;
    if (file) onUploaded(view, typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "");
  });
  const busy = state.kind === "working";

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  return (
    <div className="flex flex-col items-start gap-[20px] sm:flex-row sm:items-center sm:gap-[32px]">
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png"
        className="peer sr-only"
        disabled={busy}
        aria-describedby={`${id}-help`}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          latest.current = file ?? null;
          void send(file);
        }}
      />
      <label
        htmlFor={id}
        className="relative flex size-[160px] shrink-0 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-full border-[1.5px] border-dashed border-[#717171] bg-[var(--onb-avatar)] text-[var(--onb-muted)] peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus)]"
      >
        {preview ? (
          <img src={preview} alt="Your profile picture" className="absolute inset-0 size-full object-cover" />
        ) : (
          <>
            <Icon name="image-plus" size={30} />
            <span className="mt-[4px] text-[12px] leading-[16px] font-medium">
              {busy ? "Uploading…" : uploaded ? "Uploaded" : "Upload"}
            </span>
          </>
        )}
        <span className="sr-only">{preview || uploaded ? "Change profile picture" : "Upload profile picture"}</span>
      </label>
      <div id={`${id}-help`} className="flex min-w-0 flex-1 flex-col gap-[8px]">
        <p className="text-[18px] leading-[28px] font-bold">Profile picture</p>
        <p className="text-[14px] leading-[22px] text-[var(--onb-muted)]">
          Upload a clear photo of yourself for your personal profile. Choose a recent, front-facing picture.
        </p>
        <p className="onb-note">Supported: JPG, PNG. Max 5 MB.</p>
        {state.kind === "error" ? (
          <p className="flex items-start gap-1.5 text-[13px] text-danger" role="alert">
            <Icon name="circle-alert" size={16} className="mt-0.5 shrink-0" />
            {state.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
