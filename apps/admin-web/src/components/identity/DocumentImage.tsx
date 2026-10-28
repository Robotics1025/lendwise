"use client";

import type { IdentityDocumentKind } from "@zenka/api-types";
import { useState } from "react";

import { identityDocumentUrl } from "@/lib/client-api";
import { DOCUMENT_LABELS } from "@/lib/identity";

import { Icon } from "../Icon";
import { Modal } from "../Modal";

const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4];

/**
 * One ID image, streamed through /api/identity-reviews/{id}/documents/{kind} (no-store; the backend
 * audits every read). Shows a skeleton while loading and a Retry on failure; opens full size in a
 * viewer with zoom and rotate (buttons, or + − R 0 on the keyboard).
 */
export function DocumentImage({ accountId, kind, name, uploaded }: { accountId: string; kind: IdentityDocumentKind; name: string; uploaded: boolean }) {
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const label = DOCUMENT_LABELS[kind];
  const src = identityDocumentUrl(accountId, kind, attempt);

  if (!uploaded) {
    return (
      <figure className="flex flex-col gap-2">
        <div className="flex aspect-[4/3] items-center justify-center rounded-card border border-dashed border-text-muted/50 bg-surface-raised p-3 text-center text-sm text-text-muted">
          Not uploaded
        </div>
        <figcaption className="text-sm font-semibold">{label}</figcaption>
      </figure>
    );
  }

  return (
    <figure className="flex flex-col gap-2">
      <div className="relative aspect-[4/3] overflow-hidden rounded-card border border-line bg-surface-raised">
        {state === "loading" ? <div aria-hidden="true" className="skeleton absolute inset-0 rounded-none" /> : null}
        {state === "error" ? (
          <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-sm">
            <Icon name="image" size={22} className="text-text-muted" />
            Couldn&apos;t load the {label.toLowerCase()}.
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => {
                setState("loading");
                setAttempt((a) => a + 1);
              }}
            >
              <Icon name="refresh-cw" size={16} />
              Retry
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setOpen(true)} className="group block size-full" aria-label={`Open ${label.toLowerCase()} full size`}>
            {/* eslint-disable-next-line @next/next/no-img-element -- authenticated, uncacheable bytes from our proxy; next/image would cache them */}
            <img
              key={src}
              src={src}
              alt={`${label} of ${name}`}
              onLoad={() => setState("loaded")}
              onError={() => setState("error")}
              className={`size-full object-contain transition-opacity ${state === "loaded" ? "opacity-100" : "opacity-0"}`}
            />
            <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-chip bg-brand-navy/80 px-2 py-1 text-xs font-semibold text-white">
              <Icon name="maximize" size={14} />
              Full size
            </span>
          </button>
        )}
      </div>
      <figcaption className="text-sm font-semibold">{label}</figcaption>
      <DocumentViewer open={open} onClose={() => setOpen(false)} src={src} title={`${label} — ${name}`} alt={`${label} of ${name}`} />
    </figure>
  );
}

export function DocumentViewer({ open, onClose, src, title, alt }: { open: boolean; onClose: () => void; src: string; title: string; alt: string }) {
  const [zoom, setZoom] = useState(2); // index into ZOOMS (100%)
  const [rotation, setRotation] = useState(0);
  const scale = ZOOMS[zoom];
  const zoomIn = () => setZoom((z) => Math.min(z + 1, ZOOMS.length - 1));
  const zoomOut = () => setZoom((z) => Math.max(z - 1, 0));
  const rotate = () => setRotation((r) => (r + 90) % 360);
  const reset = () => {
    setZoom(2);
    setRotation(0);
  };
  const tool = "inline-flex size-11 items-center justify-center rounded-full border border-white/25 hover:bg-white/10 disabled:opacity-40";

  return (
    <Modal
      open={open}
      onClose={() => {
        reset();
        onClose();
      }}
      title={title}
      variant="viewer"
      onKeyDown={(e) => {
        if (e.key === "+" || e.key === "=") zoomIn();
        else if (e.key === "-") zoomOut();
        else if (e.key === "r" || e.key === "R") rotate();
        else if (e.key === "0") reset();
      }}
      headerExtra={
        <div role="toolbar" aria-label="Image controls" className="flex items-center gap-2">
          <button type="button" className={tool} onClick={zoomOut} disabled={zoom === 0} aria-label="Zoom out">
            <Icon name="zoom-out" size={20} />
          </button>
          <span aria-live="polite" className="w-14 text-center text-sm tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button type="button" className={tool} onClick={zoomIn} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in">
            <Icon name="zoom-in" size={20} />
          </button>
          <button type="button" className={tool} onClick={rotate} aria-label="Rotate 90 degrees clockwise">
            <Icon name="rotate-cw" size={20} />
          </button>
          <button type="button" className={tool} onClick={reset} aria-label="Reset zoom and rotation">
            <Icon name="rotate-ccw" size={20} />
          </button>
        </div>
      }
    >
      <div className="flex min-h-full min-w-full items-center justify-center overflow-auto p-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- see DocumentImage */}
        <img
          src={src}
          alt={alt}
          data-testid="viewer-image"
          style={{ transform: `rotate(${rotation}deg) scale(${scale})` }}
          className="max-h-[75dvh] max-w-full origin-center object-contain transition-transform duration-150 motion-reduce:transition-none"
        />
      </div>
      <p className="px-5 pb-3 text-xs text-white/70">Keys: + and − zoom, R rotates, 0 resets, Esc closes.</p>
    </Modal>
  );
}
