"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { IdentityDetailsRequest, IdentityDocumentKind, IdentityView } from "@/lib/api-types";
import { getIdentity, saveIdentityDetails, submitIdentity } from "@/lib/client-api";
import { createIdempotencyKeyStore, shouldKeepKeyAfterFailure, type KeyGenerator } from "@/lib/idempotency";
import { DOCUMENT_LABEL, describeMissing, formatDateOfBirth } from "@/lib/identity";

import { Icon } from "../Icon";
import { IdentityDetailsForm } from "./IdentityDetailsForm";
import { IdentityStatusPanel } from "./IdentityStatusPanel";
import { PhotoCapture, type PhotoCaptureHandle } from "./PhotoCapture";

const PHOTO_HINTS: Partial<Record<IdentityDocumentKind, string>> = {
  id_front: "Lay the card flat in good light. All 4 corners visible, no glare, text sharp.",
  id_back: "Turn the card over. All 4 corners visible, no glare or fingers over the text.",
  selfie: "Face the camera in good light. No hat, sunglasses or face covering.",
};

type Load = { kind: "loading" } | { kind: "error"; message: string } | { kind: "loaded"; view: IdentityView };

/**
 * "Verify your identity": NIN, card number and date of birth, then photos of the ID (and a selfie
 * when the backend asks for one), then submit for a manual check (ADR 0006). Used as onboarding
 * step 3 and on /verify-identity.
 */
export function IdentityVerification({
  variant,
  next = null,
  onSubmitted,
  onSkip,
  now,
  generateKey,
}: {
  variant: "onboarding" | "page";
  /** Where to continue after submitting, on the standalone page. */
  next?: "apply" | null;
  /** Onboarding: identity is now pending (or already was). */
  onSubmitted?: (view: IdentityView) => void;
  /** Onboarding: "I'll do this later". */
  onSkip?: () => void;
  now?: Date;
  generateKey?: KeyGenerator;
}) {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [editingDetails, setEditingDetails] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [rejectionNote, setRejectionNote] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [busyKinds, setBusyKinds] = useState<Set<IdentityDocumentKind>>(new Set());
  const [photoErrors, setPhotoErrors] = useState<Partial<Record<IdentityDocumentKind, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const photoRefs = useRef<Partial<Record<IdentityDocumentKind, PhotoCaptureHandle | null>>>({});
  const detailsKeys = useRef(createIdempotencyKeyStore(generateKey));
  const submitKeys = useRef(createIdempotencyKeyStore(generateKey));
  const inFlight = useRef(false);

  const fetchView = useCallback(async () => {
    setLoad({ kind: "loading" });
    const result = await getIdentity();
    setLoad(result.ok ? { kind: "loaded", view: result.data } : { kind: "error", message: result.message });
  }, []);

  useEffect(() => {
    void fetchView();
  }, [fetchView]);

  const view = load.kind === "loaded" ? load.view : null;
  const status = view?.status ?? null;
  const showPanel = status === "pending" || status === "verified" || (status === "rejected" && !fixing);
  const detailsSaved = Boolean(view?.nin_masked) && status !== "not_started";
  const showDetailsForm = view !== null && !showPanel && (!detailsSaved || editingDetails);
  const mode = load.kind !== "loaded" ? load.kind : showPanel ? `panel-${status}` : showDetailsForm ? "details" : "photos";

  // Each new screen announces itself: move focus to its heading.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current && variant === "page") {
      firstRender.current = false;
      return;
    }
    firstRender.current = false;
    headingRef.current?.focus();
  }, [mode, variant]);

  const setBusy = useCallback((kind: IdentityDocumentKind, busy: boolean) => {
    setBusyKinds((current) => {
      if (current.has(kind) === busy) return current;
      const nextSet = new Set(current);
      if (busy) nextSet.add(kind);
      else nextSet.delete(kind);
      return nextSet;
    });
  }, []);

  async function saveDetails(details: IdentityDetailsRequest) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setDetailsError(null);
    const key = detailsKeys.current.keyFor(details);
    const result = await saveIdentityDetails(details, key);
    inFlight.current = false;
    setSaving(false);
    if (result.ok) {
      detailsKeys.current.reset();
      setEditingDetails(false);
      setLoad({ kind: "loaded", view: result.data });
      return;
    }
    if (!shouldKeepKeyAfterFailure(result.status, result.code)) detailsKeys.current.reset();
    if (result.code === "identity_locked") {
      await fetchView();
      return;
    }
    setDetailsError(result.message);
  }

  async function submit() {
    if (!view || inFlight.current) return;
    const required: IdentityDocumentKind[] = view.selfie_required ? ["id_front", "id_back", "selfie"] : ["id_front", "id_back"];
    const have = new Set(view.documents.map((d) => d.kind));
    const missing = required.filter((k) => !have.has(k));
    if (missing.length > 0) {
      setPhotoErrors(Object.fromEntries(missing.map((k) => [k, `Add a photo: ${DOCUMENT_LABEL[k].toLowerCase()}.`])));
      setSubmitError(null);
      photoRefs.current[missing[0]!]?.focus();
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const key = submitKeys.current.keyFor({ submit: view.documents });
    const result = await submitIdentity(key);
    inFlight.current = false;
    setSubmitting(false);
    if (result.ok) {
      submitKeys.current.reset();
      setFixing(false);
      setLoad({ kind: "loaded", view: result.data });
      if (variant === "onboarding") onSubmitted?.(result.data);
      return;
    }
    if (!shouldKeepKeyAfterFailure(result.status, result.code)) submitKeys.current.reset();
    if (result.code === "identity_incomplete" && result.missing?.length) {
      setSubmitError(`We still need ${describeMissing(result.missing)}.`);
    } else if (result.code === "identity_locked") {
      await fetchView();
    } else {
      setSubmitError(result.message);
    }
  }

  function onUploaded(kind: IdentityDocumentKind, updated: IdentityView) {
    setPhotoErrors((errors) => ({ ...errors, [kind]: undefined }));
    setLoad({ kind: "loaded", view: updated });
  }

  if (load.kind === "loading") {
    return (
      <div aria-busy="true">
        <p className="sr-only" role="status">
          Loading your identity details…
        </p>
        <div className="space-y-4" aria-hidden="true">
          <div className="h-9 w-2/3 animate-pulse rounded bg-surface-raised" />
          <div className="h-5 w-full animate-pulse rounded bg-surface-raised" />
          <div className="h-40 animate-pulse rounded-card bg-surface-raised" />
        </div>
      </div>
    );
  }

  if (load.kind === "error") {
    return (
      <div className="alert-error space-y-3" role="alert">
        <p>{load.message}</p>
        <button type="button" className="btn-secondary" onClick={() => void fetchView()}>
          <Icon name="refresh-cw" size={18} />
          Try again
        </button>
      </div>
    );
  }

  const v = load.view;

  if (showPanel) {
    const panelStatus = v.status as "pending" | "verified" | "rejected";
    return (
      <IdentityStatusPanel status={panelStatus} rejectionReason={v.rejection_reason} headingRef={headingRef}>
        {panelStatus === "rejected" ? (
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setRejectionNote(v.rejection_reason);
              setFixing(true);
            }}
          >
            <Icon name="pencil" size={20} />
            Fix and resubmit
          </button>
        ) : variant === "onboarding" ? (
          <button type="button" className="btn-primary" onClick={() => onSubmitted?.(v)}>
            Continue
          </button>
        ) : next === "apply" ? (
          <Link href="/apply" className="btn-primary">
            Continue to your application
            <Icon name="arrow-right" size={20} />
          </Link>
        ) : (
          <Link href="/" className="btn-primary">
            Go to my dashboard
          </Link>
        )}
      </IdentityStatusPanel>
    );
  }

  const photoKinds: IdentityDocumentKind[] = v.selfie_required ? ["id_front", "id_back", "selfie"] : ["id_front", "id_back"];
  const uploadedAt = (kind: IdentityDocumentKind) => v.documents.find((d) => d.kind === kind)?.uploaded_at ?? null;
  const uploading = busyKinds.size > 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
          Verify your identity
        </h1>
        <p className="mt-2 text-text-muted">
          The law requires us to confirm who you are before we lend, and we only send money to a line in your own
          name. Have your National ID card ready; it takes about 3 minutes.
        </p>
        <p className="mt-3 flex items-start gap-2 text-sm text-text-muted">
          <Icon name="lock" size={18} className="mt-0.5 shrink-0 text-brand-green-text" />
          Your ID photos are encrypted and seen only by our verification team.
        </p>
      </div>

      {rejectionNote ? (
        <div className="notice-info" role="note">
          <p className="font-semibold">What to fix</p>
          <p className="mt-1">{rejectionNote}</p>
        </div>
      ) : null}

      <ol className="flex gap-2 text-sm font-semibold" aria-label="Progress">
        <li className={`flex items-center gap-1.5 ${showDetailsForm ? "text-text" : "text-brand-green-text"}`}>
          <span className={`flex size-6 items-center justify-center rounded-full text-xs ${showDetailsForm ? "bg-brand-mint text-brand-navy" : "bg-mint-wash"}`}>
            {showDetailsForm ? "1" : <Icon name="check" size={14} />}
          </span>
          ID details
          {showDetailsForm ? <span className="sr-only">(current)</span> : <span className="sr-only">(done)</span>}
        </li>
        <li aria-hidden="true" className="text-text-muted">
          —
        </li>
        <li className={`flex items-center gap-1.5 ${showDetailsForm ? "text-text-muted" : "text-text"}`}>
          <span className={`flex size-6 items-center justify-center rounded-full text-xs ${showDetailsForm ? "bg-line" : "bg-brand-mint text-brand-navy"}`}>
            2
          </span>
          Photos
          {showDetailsForm ? null : <span className="sr-only">(current)</span>}
        </li>
      </ol>

      {showDetailsForm ? (
        <IdentityDetailsForm
          pending={saving}
          serverError={detailsError}
          onSave={(details) => void saveDetails(details)}
          onCancel={detailsSaved ? () => setEditingDetails(false) : undefined}
          now={now}
        />
      ) : (
        <>
          <section aria-labelledby="id-details-summary" className="rounded-card border border-line bg-surface-raised p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 id="id-details-summary" className="font-semibold">
                Your ID details
              </h2>
              <button
                type="button"
                className="link inline-flex min-h-11 items-center gap-1 text-sm"
                onClick={() => setEditingDetails(true)}
              >
                <Icon name="pencil" size={16} />
                Change<span className="sr-only"> your ID details</span>
              </button>
            </div>
            <dl className="mt-1 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[8rem_1fr]">
              <dt className="text-text-muted">NIN</dt>
              <dd className="font-mono font-medium">{v.nin_masked}</dd>
              <dt className="text-text-muted">Card number</dt>
              <dd className="font-mono font-medium">{v.card_number_masked}</dd>
              <dt className="text-text-muted">Date of birth</dt>
              <dd className="font-medium">{v.date_of_birth ? formatDateOfBirth(v.date_of_birth) : "—"}</dd>
            </dl>
          </section>

          <section aria-labelledby="id-photos-heading" className="flex flex-col gap-4">
            <div>
              <h2 id="id-photos-heading" className="text-xl font-semibold">
                Photos of your ID
              </h2>
              <p className="mt-1 text-sm text-text-muted">
                Your phone&apos;s camera opens. Large photos are made smaller before they are sent.
              </p>
            </div>
            {photoKinds.map((kind) => (
              <PhotoCapture
                key={kind}
                ref={(handle) => {
                  photoRefs.current[kind] = handle;
                }}
                kind={kind}
                hint={PHOTO_HINTS[kind] ?? ""}
                uploadedAt={uploadedAt(kind)}
                externalError={photoErrors[kind] ?? null}
                disabled={submitting}
                onUploaded={(updated) => onUploaded(kind, updated)}
                onBusyChange={(busy) => setBusy(kind, busy)}
              />
            ))}
          </section>

          {submitError ? (
            <p role="alert" className="alert-error">
              {submitError}
            </p>
          ) : null}

          <button
            type="button"
            className="btn-primary w-full"
            disabled={submitting || uploading}
            onClick={() => void submit()}
          >
            {submitting ? "Sending…" : uploading ? "Waiting for uploads…" : "Send for checking"}
          </button>
        </>
      )}

      {variant === "onboarding" && onSkip ? (
        <button type="button" className="link mx-auto inline-flex min-h-11 items-center text-sm" onClick={onSkip}>
          I&apos;ll do this later
        </button>
      ) : null}
    </div>
  );
}
