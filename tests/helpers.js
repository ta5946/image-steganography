/**
 * Shared helpers for the tests: synthetic images and a fixed random generator.
 */

import { seededRandom } from "../src/stego.js";

/** Fixed random generator, so every test run sees the same images. */
export function fixedRandom(seed = 1) {
  return seededRandom([seed, 0x9e3779b9, 0x243f6a88, 0xb7e15162]);
}

/**
 * Makes an opaque RGBA image whose 256 values have uneven random weights,
 * so the counts of each pair of values 2k and 2k + 1 differ, as in a clean photo.
 */
export function makeCover(width = 120, height = 100, seed = 1) {
  const random = fixedRandom(seed);
  const cumulative = new Float64Array(256);
  let total = 0;
  for (let v = 0; v < 256; v++) cumulative[v] = total += 0.3 + random();
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const target = random() * total;
      let v = 0;
      while (cumulative[v] < target) v++;
      pixels[i + c] = v;
    }
    pixels[i + 3] = 255;
  }
  return pixels;
}

/** Fast key derivation for tests, so they don't spend seconds on 600,000 iterations. */
export const FAST = 1000;
