/**
 * Measures and attacks: MSE, PSNR, the LSB plane and the chi-square attack of
 * Westfeld and Pfitzmann. All functions work on RGBA pixel arrays.
 */

import { opaqueSlots } from "./stego.js";

/** Mean squared error over the red, green and blue values of two images of equal size. */
export function mse(a, b) {
  if (a.length !== b.length) throw new Error("Images differ in size");
  let sum = 0;
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let c = 0; c < 3; c++) {
      const d = a[i + c] - b[i + c];
      sum += d * d;
    }
    count += 3;
  }
  return count ? sum / count : 0;
}

/** Peak signal-to-noise ratio in decibels for 8 bit values, Infinity for identical images. */
export function psnr(meanSquaredError) {
  if (meanSquaredError === 0) return Infinity;
  return 10 * Math.log10((255 * 255) / meanSquaredError);
}

/**
 * Structural similarity index (SSIM) of the brightness of two images, from 1 for identical
 * images down to 0 and below. It compares local means, contrasts and structure in windows of
 * 8 × 8 pixels, moved by 4 pixels at a time, and averages them.
 */
export function ssim(a, b, width, height, { window = 8, stride = 4 } = {}) {
  if (a.length !== b.length || a.length !== width * height * 4) throw new Error("Images differ in size");
  const luma = (pixels) => {
    const out = new Float64Array(width * height);
    for (let i = 0; i < out.length; i++) {
      out[i] = 0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2];
    }
    return out;
  };
  const x = luma(a);
  const y = luma(b);
  const c1 = (0.01 * 255) ** 2;
  const c2 = (0.03 * 255) ** 2;
  const w = Math.min(window, width);
  const h = Math.min(window, height);
  let total = 0;
  let count = 0;
  for (let top = 0; top + h <= height; top += stride) {
    for (let left = 0; left + w <= width; left += stride) {
      let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
      for (let row = top; row < top + h; row++) {
        for (let col = left; col < left + w; col++) {
          const u = x[row * width + col];
          const v = y[row * width + col];
          sx += u; sy += v; sxx += u * u; syy += v * v; sxy += u * v;
        }
      }
      const n = w * h;
      const mx = sx / n;
      const my = sy / n;
      const vx = sxx / n - mx * mx;
      const vy = syy / n - my * my;
      const cov = sxy / n - mx * my;
      total += ((2 * mx * my + c1) * (2 * cov + c2)) / ((mx * mx + my * my + c1) * (vx + vy + c2));
      count++;
    }
  }
  return total / count;
}

/**
 * Amplifies the last bit of every red, green and blue value to 0 or 255,
 * which makes hidden data visible. Plane 1 shows the second lowest bit instead.
 * Skipped (not fully opaque) pixels turn gray.
 */
export function lsbPlane(pixels, plane = 0) {
  const out = new Uint8ClampedArray(pixels.length);
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] === 255) {
      out[i] = ((pixels[i] >> plane) & 1) * 255;
      out[i + 1] = ((pixels[i + 1] >> plane) & 1) * 255;
      out[i + 2] = ((pixels[i + 2] >> plane) & 1) * 255;
    } else {
      out[i] = out[i + 1] = out[i + 2] = 128;
    }
    out[i + 3] = 255;
  }
  return out;
}

/** Natural logarithm of the gamma function (Lanczos approximation). */
function logGamma(x) {
  const g = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = 0.99999999999980993;
  const t = x + 7.5;
  for (let i = 0; i < 8; i++) a += g[i] / (x + i + 1);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Regularized upper incomplete gamma function Q(a, x), as in Numerical Recipes. */
export function gammaQ(a, x) {
  if (x <= 0) return 1;
  if (x < a + 1) {
    let sum = 1 / a;
    let term = sum;
    for (let n = 1; n < 1000; n++) {
      term *= x / (a + n);
      sum += term;
      if (Math.abs(term) < Math.abs(sum) * 1e-15) break;
    }
    return Math.max(0, 1 - sum * Math.exp(-x + a * Math.log(x) - logGamma(a)));
  }
  const tiny = 1e-300;
  let b = x + 1 - a;
  let c = 1 / tiny;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-15) break;
  }
  return Math.min(1, Math.exp(-x + a * Math.log(x) - logGamma(a)) * h);
}

/** Probability that a chi-square statistic this large happens by chance, with the given degrees of freedom. */
export function chiSquareSurvival(statistic, dof) {
  return gammaQ(dof / 2, statistic / 2);
}

/** Smallest expected count of a pair of values that the test still uses. */
export const MIN_EXPECTED = 5;

/**
 * Chi-square test of Westfeld and Pfitzmann on a histogram of 256 values.
 * Embedding random bits makes the counts of 2k and 2k + 1 nearly equal, so a high
 * probability means that the values look like LSB embedding.
 */
export function chiSquareFromHistogram(histogram) {
  let statistic = 0;
  let pairs = 0;
  for (let k = 0; k < 128; k++) {
    const expected = (histogram[2 * k] + histogram[2 * k + 1]) / 2;
    if (expected < MIN_EXPECTED) continue;
    const d = histogram[2 * k] - expected;
    statistic += (d * d) / expected;
    pairs++;
  }
  if (pairs < 2) return { statistic, dof: 0, probability: 0 };
  const dof = pairs - 1;
  return { statistic, dof, probability: chiSquareSurvival(statistic, dof) };
}

/**
 * Runs the chi-square attack over growing portions of the image in scan order:
 * the first 1%, the first 2% and so on, pooled over the red, green and blue values.
 * Returns one point per step with the portion (0 to 1) and the probability.
 */
export function chiSquareCurve(pixels, steps = 100) {
  const slots = opaqueSlots(pixels);
  const histogram = new Float64Array(256);
  const curve = [];
  let next = 0;
  for (let step = 1; step <= steps; step++) {
    const end = Math.round((slots.length * step) / steps);
    for (; next < end; next++) histogram[pixels[slots[next]]]++;
    curve.push({ portion: step / steps, probability: chiSquareFromHistogram(histogram).probability });
  }
  return curve;
}

/**
 * Runs the chi-square test on each step of the image on its own, rather than on growing portions,
 * which shows where the embedded data ends more precisely than the growing curve.
 */
export function chiSquareWindows(pixels, steps = 100) {
  const slots = opaqueSlots(pixels);
  const windows = [];
  for (let step = 0; step < steps; step++) {
    const histogram = new Float64Array(256);
    const start = Math.round((slots.length * step) / steps);
    const end = Math.round((slots.length * (step + 1)) / steps);
    for (let i = start; i < end; i++) histogram[pixels[slots[i]]]++;
    windows.push({ portion: (step + 1) / steps, probability: chiSquareFromHistogram(histogram).probability });
  }
  return windows;
}

/** Mean probability of the first steps of the growing curve above which the image is suspicious. */
export const SUSPICIOUS = 0.2;
/** Number of first steps of the growing curve that decide whether the image is suspicious. */
export const EARLY_STEPS = 10;
/** Probability below which a single step counts as clean. */
export const CLEAN = 0.2;

/**
 * Reads the chi-square results the way Eve would.
 * The image is suspicious when the first steps of the growing curve look like embedded data
 * on average, which is steadier than a single step on a small image.
 * The estimated end of the data is the last step of the run of non-clean windows from the start,
 * where a single clean window inside the run is forgiven.
 */
export function verdict(curve, windows) {
  const early = curve.slice(0, EARLY_STEPS);
  const mean = early.reduce((sum, point) => sum + point.probability, 0) / Math.max(1, early.length);
  if (!early.length || mean < SUSPICIOUS) return { suspicious: false, endPortion: 0 };
  let last = 0;
  for (let i = 1; i < windows.length; i++) {
    if (windows[i].probability >= CLEAN) last = i;
    else if (i + 1 >= windows.length || windows[i + 1].probability < CLEAN) break;
  }
  return { suspicious: true, endPortion: windows[last].portion };
}

/** Share of values with hidden bits above which RS analysis counts an image as suspicious. */
export const RS_SUSPICIOUS = 0.1;

/** Smoothness of a group of values: the sum of absolute differences between neighbors. */
function smoothness(group) {
  let sum = 0;
  for (let i = 1; i < group.length; i++) sum += Math.abs(group[i] - group[i - 1]);
  return sum;
}

/** Flips value pairs 2k ↔ 2k + 1 (sign 1) or 2k - 1 ↔ 2k (sign -1), clamped to 0 to 255. */
function flip(value, sign) {
  if (sign === 1) return value ^ 1;
  const flipped = value % 2 === 0 ? value - 1 : value + 1;
  return Math.min(255, Math.max(0, flipped));
}

/**
 * Counts regular and singular groups for the mask [0, 1, 1, 0] with the given sign.
 * A group is regular when flipping makes it less smooth, and singular when it makes it smoother.
 */
function countGroups(groups, sign, flipAll) {
  let regular = 0;
  let singular = 0;
  const mask = [0, sign, sign, 0];
  const original = new Array(4);
  const flipped = new Array(4);
  for (const group of groups) {
    for (let i = 0; i < 4; i++) {
      original[i] = flipAll ? group[i] ^ 1 : group[i];
      flipped[i] = mask[i] ? flip(original[i], mask[i]) : original[i];
    }
    const before = smoothness(original);
    const after = smoothness(flipped);
    if (after > before) regular++;
    else if (after < before) singular++;
  }
  return { regular: regular / groups.length, singular: singular / groups.length };
}

/**
 * RS analysis of Fridrich, Goljan and Du. It splits each color channel into groups of 4
 * horizontally neighboring opaque pixels and compares how flipping the last bits changes
 * their smoothness. LSB embedding makes the regular and singular groups of the two masks
 * drift apart in a known way, which gives an estimate of the share of values that carry
 * hidden bits, wherever in the image they are. Returns that share from 0 to 1.
 */
export function rsAnalysis(pixels, width, height) {
  const groups = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x + 4 <= width; x += 4) {
      const base = (y * width + x) * 4;
      let opaque = true;
      for (let i = 0; i < 4; i++) if (pixels[base + i * 4 + 3] !== 255) opaque = false;
      if (!opaque) continue;
      for (let c = 0; c < 3; c++) {
        groups.push([pixels[base + c], pixels[base + 4 + c], pixels[base + 8 + c], pixels[base + 12 + c]]);
      }
    }
  }
  if (!groups.length) return { rate: 0 };

  const m = countGroups(groups, 1, false);
  const minus = countGroups(groups, -1, false);
  const m1 = countGroups(groups, 1, true);
  const minus1 = countGroups(groups, -1, true);
  const d0 = m.regular - m.singular;
  const d1 = m1.regular - m1.singular;
  const e0 = minus.regular - minus.singular;
  const e1 = minus1.regular - minus1.singular;

  const a = 2 * (d1 + d0);
  const b = e0 - e1 - d1 - 3 * d0;
  const c = d0 - e0;
  let x;
  if (Math.abs(a) < 1e-12) {
    x = Math.abs(b) < 1e-12 ? 0 : -c / b;
  } else {
    const discriminant = Math.max(0, b * b - 4 * a * c);
    const roots = [(-b + Math.sqrt(discriminant)) / (2 * a), (-b - Math.sqrt(discriminant)) / (2 * a)];
    x = Math.abs(roots[0]) < Math.abs(roots[1]) ? roots[0] : roots[1];
  }
  const rate = x / (x - 0.5);
  return { rate: Math.min(1, Math.max(0, rate)), regular: m.regular, singular: m.singular };
}
