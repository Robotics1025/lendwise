import { afterEach, describe, expect, it, vi } from "vitest";

import { canSendAsIs, fitWithin, jpegName, MAX_UPLOAD_BYTES, prepareImage } from "./image";

afterEach(() => vi.unstubAllGlobals());

describe("fitWithin", () => {
  it("scales the longest side down to the limit, keeping the shape", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1500, height: 2000 });
  });
  it("never scales up", () => {
    expect(fitWithin(1200, 800)).toEqual({ width: 1200, height: 800 });
  });
});

describe("canSendAsIs", () => {
  it("only for accepted types within the size and pixel limits", () => {
    expect(canSendAsIs("image/jpeg", 1_000_000, 1600, 1200)).toBe(true);
    expect(canSendAsIs("image/png", 1_000_000, 2400, 1200)).toBe(false);
    expect(canSendAsIs("image/webp", MAX_UPLOAD_BYTES + 1, 1600, 1200)).toBe(false);
    expect(canSendAsIs("image/heic", 1_000_000, 1600, 1200)).toBe(false);
  });
});

it("renames re-encoded photos to .jpg", () => {
  expect(jpegName("IMG_2041.HEIC")).toBe("IMG_2041.jpg");
  expect(jpegName("")).toBe("photo.jpg");
});

/** jsdom has no image decoder or canvas, so stand in for createImageBitmap and canvas.toBlob. */
function stubDecoder(width: number, height: number, encodedBytes = 900_000) {
  const close = vi.fn();
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width, height, close })));
  const drawImage = vi.fn();
  const canvases: HTMLCanvasElement[] = [];
  const realCreate = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation(((tag: string) => {
    const el = realCreate(tag);
    if (tag === "canvas") {
      const canvas = el as HTMLCanvasElement;
      canvas.getContext = (() => ({ drawImage })) as unknown as HTMLCanvasElement["getContext"];
      canvas.toBlob = (cb: BlobCallback, type?: string) =>
        cb(new Blob([new Uint8Array(encodedBytes)], { type: type ?? "image/png" }));
      canvases.push(canvas);
    }
    return el;
  }) as typeof document.createElement);
  return { close, drawImage, canvases };
}

describe("prepareImage", () => {
  afterEach(() => vi.restoreAllMocks());

  it("downscales a large phone photo to a JPEG about 2000 px on the long side", async () => {
    const { canvases, drawImage, close } = stubDecoder(4032, 3024);
    const file = new File([new Uint8Array(6_000_000)], "IMG_1.png", { type: "image/png" });
    const result = await prepareImage(file);
    expect(result).toMatchObject({ ok: true, width: 2000, height: 1500, filename: "IMG_1.jpg" });
    expect(result.ok && result.blob.type).toBe("image/jpeg");
    expect(canvases[0]).toMatchObject({ width: 2000, height: 1500 });
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(close).toHaveBeenCalled();
  });

  it("sends a small accepted photo unchanged", async () => {
    const { canvases } = stubDecoder(1600, 1200);
    const file = new File([new Uint8Array(500_000)], "id.jpg", { type: "image/jpeg" });
    const result = await prepareImage(file);
    expect(result).toMatchObject({ ok: true, blob: file, filename: "id.jpg" });
    expect(canvases).toHaveLength(0);
  });

  it("refuses photos too small to read", async () => {
    stubDecoder(800, 500);
    const file = new File([new Uint8Array(10)], "tiny.jpg", { type: "image/jpeg" });
    expect(await prepareImage(file)).toEqual({ ok: false, error: "image_too_small" });
  });

  it("reports a file the browser can't decode as unsupported", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new Error("bad"))));
    vi.stubGlobal("Image", undefined);
    const file = new File(["%PDF-1.7"], "id.pdf", { type: "application/pdf" });
    expect(await prepareImage(file)).toEqual({ ok: false, error: "unsupported_image" });
  });

  it("gives up with file_too_large if even the lowest quality is over 5 MB", async () => {
    stubDecoder(4000, 3000, MAX_UPLOAD_BYTES + 1);
    const file = new File([new Uint8Array(10)], "big.png", { type: "image/png" });
    expect(await prepareImage(file)).toEqual({ ok: false, error: "file_too_large" });
  });
});
