/**
 * Prepares an ID photo for upload in the browser. Phone cameras produce 12–50 MP photos well over
 * the contract's 5 MB limit, so large images are scaled down (longest side about 2000 px) and
 * re-encoded as JPEG before they leave the phone. The backend still checks type, size and pixels.
 */

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_LONG_SIDE = 2000;
export const MIN_SHORT_SIDE = 600;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
const JPEG_QUALITY = 0.85;

export type PrepareError = "unsupported_image" | "image_too_small" | "file_too_large";

export type PrepareResult =
  | { ok: true; blob: Blob; width: number; height: number; filename: string }
  | { ok: false; error: PrepareError };

/** Borrower wording for the contract's upload errors (and the same checks done here first). */
export const UPLOAD_ERROR_TEXT: Record<string, string> = {
  unsupported_image: "This file isn't a photo we can read. Take a new photo, or choose a JPEG, PNG or WebP image.",
  image_too_small: "This photo is too small to read. Hold the camera closer so the card fills the frame.",
  file_too_large: "This photo is larger than 5 MB. Take it again, or choose a smaller image.",
  identity_locked: "Your ID is already being checked, so photos can't be changed right now.",
};

/** Scales (width, height) down to fit within `maxSide` on the longest side; never scales up. */
export function fitWithin(width: number, height: number, maxSide = MAX_LONG_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest === 0) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Whether the file can be sent as it is, without decoding and re-encoding it. */
export function canSendAsIs(type: string, size: number, width: number, height: number): boolean {
  return (
    (ACCEPTED_TYPES as readonly string[]).includes(type) &&
    size <= MAX_UPLOAD_BYTES &&
    Math.max(width, height) <= MAX_LONG_SIDE
  );
}

export function jpegName(name: string): string {
  const base = name.replace(/\.[^./\\]+$/, "") || "photo";
  return `${base}.jpg`;
}

interface Decoded {
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
  close: () => void;
}

async function decode(file: Blob): Promise<Decoded | null> {
  if (typeof createImageBitmap === "function") {
    try {
      // Honour the camera's EXIF orientation so a portrait photo isn't sent sideways.
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        close: () => bitmap.close(),
      };
    } catch {
      // Fall through to <img>, which some browsers decode more formats with (e.g. HEIC in Safari).
    }
  }
  if (typeof Image === "undefined" || typeof URL.createObjectURL !== "function") return null;
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) return null;
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      close: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality));
}

/**
 * Decodes the photo, rejects ones too small to read, and returns either the original file (when it
 * is already an accepted type within the limits) or a downscaled JPEG.
 */
export async function prepareImage(file: File, maxSide = MAX_LONG_SIDE): Promise<PrepareResult> {
  const decoded = await decode(file);
  if (!decoded) return { ok: false, error: "unsupported_image" };
  try {
    const { width, height } = decoded;
    if (Math.min(width, height) < MIN_SHORT_SIDE) return { ok: false, error: "image_too_small" };
    if (canSendAsIs(file.type, file.size, width, height)) {
      return { ok: true, blob: file, width, height, filename: file.name || "photo" };
    }
    const target = fitWithin(width, height, maxSide);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, error: "unsupported_image" };
    decoded.draw(ctx, target.width, target.height);
    // Step the quality down until the photo fits; ID text stays readable at these settings.
    for (const quality of [JPEG_QUALITY, 0.75, 0.65]) {
      const blob = await toJpeg(canvas, quality);
      if (!blob) return { ok: false, error: "unsupported_image" };
      if (blob.size <= MAX_UPLOAD_BYTES) {
        return { ok: true, blob, width: target.width, height: target.height, filename: jpegName(file.name) };
      }
    }
    return { ok: false, error: "file_too_large" };
  } finally {
    decoded.close();
  }
}
