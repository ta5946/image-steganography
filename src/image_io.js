/**
 * Loading, resizing and saving images in the browser.
 *
 * Images are decoded without premultiplied alpha and without color profile conversion,
 * so the browser keeps the pixel values that carry the hidden bits.
 */

/** Longest side, in pixels, that a cover image is shrunk to before hiding. */
export const MAX_SIDE = 1920;

const DECODE = { premultiplyAlpha: "none", colorSpaceConversion: "none" };

/** Makes a canvas and a 2D context that is meant for frequent pixel reads. */
function makeCanvas(width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true, colorSpace: "srgb" });
  return { canvas, context };
}

/**
 * Decodes an image file or blob into RGBA pixels.
 * With resize, an image larger than MAX_SIDE is shrunk once, keeping its aspect ratio.
 * With fit, it is also shrunk until it fits into that width and height.
 */
export async function loadImage(blob, { resize = false, fit = null } = {}) {
  let bitmap = await createImageBitmap(blob, DECODE);
  const original = { width: bitmap.width, height: bitmap.height };
  const scale = Math.min(
    1,
    resize ? MAX_SIDE / Math.max(original.width, original.height) : 1,
    fit ? Math.min(fit.width / original.width, fit.height / original.height) : 1,
  );
  if (scale < 1) {
    bitmap.close();
    bitmap = await createImageBitmap(blob, {
      ...DECODE,
      resizeWidth: Math.max(1, Math.floor(original.width * scale)),
      resizeHeight: Math.max(1, Math.floor(original.height * scale)),
      resizeQuality: "high",
    });
  }
  const { width, height } = bitmap;
  const { context } = makeCanvas(width, height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const pixels = context.getImageData(0, 0, width, height, { colorSpace: "srgb" }).data;
  return { pixels, width, height, original, resized: width !== original.width };
}

/** Encodes RGBA pixels as a PNG blob. */
export function savePng(pixels, width, height) {
  const { canvas, context } = makeCanvas(width, height);
  context.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG encoding failed"))), "image/png");
  });
}

/** Draws RGBA pixels onto a visible canvas, which CSS then scales to fit. */
export function drawPixels(canvas, pixels, width, height) {
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
}

/**
 * Checks that the browser keeps pixel values unchanged through the canvas and a PNG
 * round trip. Some browsers add noise to canvas data against tracking, which would
 * destroy the hidden bits.
 */
export async function selfTest() {
  const width = 32;
  const height = 32;
  const pixels = new Uint8ClampedArray(width * height * 4);
  crypto.getRandomValues(pixels);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  try {
    const loaded = await loadImage(await savePng(pixels, width, height));
    return loaded.pixels.every((value, i) => value === pixels[i]);
  } catch {
    return false;
  }
}

/** Formats a byte count for people, for example 1.2 KB or 98 KB. */
export function formatBytes(bytes) {
  if (bytes < 1000) return `${bytes} bytes`;
  if (bytes < 1e6) return `${(bytes / 1000).toFixed(bytes < 10000 ? 1 : 0)} KB`;
  return `${(bytes / 1e6).toFixed(1)} MB`;
}
