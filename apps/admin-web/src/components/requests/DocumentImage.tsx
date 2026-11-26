"use client";

import type { IdentityDocumentKind } from "@lendwise/api-types";
import { ImageOff, Maximize2, RotateCcw, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { identityDocumentUrl } from "@/lib/client-api";
import { DOCUMENT_LABELS } from "@/lib/identity";
import { cn } from "@/lib/utils";

const ZOOMS = [0.5, 0.75, 1, 1.5, 2, 3, 4];
const ONE = 2; // index of 100 %

/**
 * One ID photo, streamed through /api/identity-reviews/{id}/documents/{kind} (no-store; the
 * backend audits every read). A skeleton while it loads, Retry if it fails, and a full-size viewer
 * with zoom and rotate (buttons, or + − R 0 on the keyboard).
 */
export function DocumentImage({ accountId, kind, name, uploaded }: { accountId: string; kind: IdentityDocumentKind; name: string; uploaded: boolean }) {
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const label = DOCUMENT_LABELS[kind];
  const src = identityDocumentUrl(accountId, kind, attempt);

  return (
    <figure className="grid gap-2">
      <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-border bg-muted">
        {!uploaded ? (
          <div className="flex size-full items-center justify-center border-dashed p-3 text-center text-sm text-muted-foreground">Not uploaded</div>
        ) : state === "error" ? (
          <div role="alert" className="flex size-full flex-col items-center justify-center gap-2 p-3 text-center text-sm">
            <ImageOff aria-hidden="true" className="size-5 text-muted-foreground" />
            Couldn&apos;t load the {label.toLowerCase()}.
            <Button
              variant="outline"
              size="sm"
              className="bg-card"
              onClick={() => {
                setState("loading");
                setAttempt((a) => a + 1);
              }}
            >
              <RotateCw aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : (
          <>
            {state === "loading" ? <Skeleton aria-hidden="true" className="absolute inset-0 rounded-none" /> : null}
            <button type="button" onClick={() => setOpen(true)} className="group block size-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-inset" aria-label={`Open ${label.toLowerCase()} full size`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- authenticated, uncacheable bytes from our proxy; next/image would cache them */}
              <img
                key={src}
                src={src}
                alt={`${label} of ${name}`}
                loading="lazy"
                decoding="async"
                onLoad={() => setState("loaded")}
                onError={() => setState("error")}
                className={cn("size-full object-contain transition-opacity", state === "loaded" ? "opacity-100" : "opacity-0")}
              />
              <span aria-hidden="true" className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-brand-navy/85 px-2.5 py-1 text-xs font-medium text-white">
                <Maximize2 className="size-3.5" />
                Full size
              </span>
            </button>
          </>
        )}
      </div>
      <figcaption className="text-sm font-medium text-foreground">{label}</figcaption>
      {uploaded ? <DocumentViewer open={open} onOpenChange={setOpen} src={src} title={`${label}, ${name}`} alt={`${label} of ${name}`} /> : null}
    </figure>
  );
}

export function DocumentViewer({ open, onOpenChange, src, title, alt }: { open: boolean; onOpenChange: (open: boolean) => void; src: string; title: string; alt: string }) {
  const [zoom, setZoom] = useState(ONE);
  const [rotation, setRotation] = useState(0);
  const scale = ZOOMS[zoom]!;
  const zoomIn = () => setZoom((z) => Math.min(z + 1, ZOOMS.length - 1));
  const zoomOut = () => setZoom((z) => Math.max(z - 1, 0));
  const rotate = () => setRotation((r) => (r + 90) % 360);
  const reset = () => {
    setZoom(ONE);
    setRotation(0);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent
        className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden bg-brand-navy p-0 text-white ring-white/10 sm:max-w-5xl [&>[data-slot=dialog-close]]:text-white [&>[data-slot=dialog-close]]:hover:bg-white/10"
        onKeyDown={(e) => {
          if (e.key === "+" || e.key === "=") zoomIn();
          else if (e.key === "-") zoomOut();
          else if (e.key === "r" || e.key === "R") rotate();
          else if (e.key === "0") reset();
        }}
      >
        <DialogHeader className="flex-row flex-wrap items-center justify-between gap-3 border-b border-white/10 py-3 pl-4 pr-12">
          <DialogTitle className="text-base font-semibold text-white">{title}</DialogTitle>
          <DialogDescription className="sr-only">Keys: + and − zoom, R rotates, 0 resets, Escape closes.</DialogDescription>
          <div role="toolbar" aria-label="Image controls" className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="text-white hover:bg-white/10 hover:text-white" onClick={zoomOut} disabled={zoom === 0} aria-label="Zoom out">
              <ZoomOut aria-hidden="true" />
            </Button>
            <span aria-live="polite" className="w-12 text-center text-sm tabular-nums">
              {Math.round(scale * 100)}%
            </span>
            <Button variant="ghost" size="icon" className="text-white hover:bg-white/10 hover:text-white" onClick={zoomIn} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in">
              <ZoomIn aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" className="text-white hover:bg-white/10 hover:text-white" onClick={rotate} aria-label="Rotate 90 degrees clockwise">
              <RotateCw aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="icon" className="text-white hover:bg-white/10 hover:text-white" onClick={reset} aria-label="Reset zoom and rotation">
              <RotateCcw aria-hidden="true" />
            </Button>
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-auto">
          <div className="flex min-h-full min-w-full items-center justify-center p-6">
            {/* eslint-disable-next-line @next/next/no-img-element -- see DocumentImage */}
            <img
              src={src}
              alt={alt}
              data-testid="viewer-image"
              style={{ transform: `rotate(${rotation}deg) scale(${scale})` }}
              className="max-h-[70dvh] max-w-full origin-center object-contain transition-transform duration-150 motion-reduce:transition-none"
            />
          </div>
        </div>
        <p className="px-4 pb-3 text-xs text-white/70">Keys: + and − zoom, R rotates, 0 resets, Esc closes.</p>
      </DialogContent>
    </Dialog>
  );
}
