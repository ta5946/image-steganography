import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mse, psnr, ssim, lsbPlane, gammaQ, chiSquareSurvival, chiSquareFromHistogram,
  chiSquareCurve, chiSquareWindows, verdict, rsAnalysis,
} from "../src/analysis.js";
import { hide, randomFiller, textToBytes, TYPE_RANDOM } from "../src/stego.js";
import { makeCover } from "./helpers.js";

/** Runs the full chi-square attack and returns the curve and the verdict. */
function attack(pixels) {
  const curve = chiSquareCurve(pixels);
  return { curve, ...verdict(curve, chiSquareWindows(pixels)) };
}

test("MSE and PSNR of identical images", () => {
  const a = makeCover(20, 20);
  assert.equal(mse(a, a), 0);
  assert.equal(psnr(0), Infinity);
});

test("MSE counts only red, green and blue values", () => {
  const a = new Uint8ClampedArray([10, 10, 10, 255, 10, 10, 10, 255]);
  const b = new Uint8ClampedArray([11, 10, 10, 0, 10, 10, 13, 0]);
  assert.equal(mse(a, b), (1 + 9) / 6);
  assert.throws(() => mse(a, b.subarray(0, 4)));
});

test("PSNR matches the formula, about 51.1 dB for an MSE of 0.5", () => {
  assert.ok(Math.abs(psnr(0.5) - 51.1411) < 1e-3);
  assert.ok(Math.abs(psnr(1) - 48.1308) < 1e-3);
});

test("SSIM is 1 for identical images and drops with noise", () => {
  const a = makeCover(64, 48);
  assert.ok(Math.abs(ssim(a, a, 64, 48) - 1) < 1e-12);
  const noisy = a.map((v, i) => (i % 4 === 3 ? v : v + ((i * 7919) % 41) - 20));
  const value = ssim(a, noisy, 64, 48);
  assert.ok(value < 0.99 && value > 0);
  assert.ok(Math.abs(value - ssim(noisy, a, 64, 48)) < 1e-12);
  assert.throws(() => ssim(a, a, 10, 10));
});

test("SSIM works on images smaller than its window", () => {
  const tiny = makeCover(3, 2);
  assert.ok(Math.abs(ssim(tiny, tiny, 3, 2) - 1) < 1e-12);
});

test("the LSB plane shows last bits as 0 or 255 and skipped pixels as gray", () => {
  const plane = lsbPlane(new Uint8ClampedArray([1, 2, 3, 255, 5, 5, 5, 100]));
  assert.deepEqual([...plane], [255, 0, 255, 255, 128, 128, 128, 255]);
});

test("plane 1 shows the second lowest bit", () => {
  const plane = lsbPlane(new Uint8ClampedArray([2, 1, 3, 255]), 1);
  assert.deepEqual([...plane], [255, 0, 255, 255]);
});

test("the chi-square probability matches SciPy", () => {
  const fixtures = [
    [10, 5, 0.07523524614651217],
    [100, 120, 0.907734948041067],
    [150, 120, 0.03307348091130466],
    [0.5, 3, 0.9188914116546758],
    [50, 10, 2.669083424904495e-7],
    [127, 127, 0.4833106814532075],
  ];
  for (const [statistic, dof, expected] of fixtures) {
    const actual = chiSquareSurvival(statistic, dof);
    assert.ok(Math.abs(actual - expected) < 1e-9 + 1e-6 * expected, `${statistic}, ${dof}: ${actual}`);
  }
  assert.ok(chiSquareSurvival(300, 126) < 1e-14);
  assert.equal(chiSquareSurvival(2000, 126), 0);
  assert.equal(gammaQ(2, 0), 1);
});

test("equal pairs look embedded and unequal pairs look clean", () => {
  const equal = new Float64Array(256).fill(100);
  assert.ok(chiSquareFromHistogram(equal).probability > 0.99);
  const unequal = new Float64Array(256).map((_, v) => (v % 2 ? 60 : 140));
  assert.ok(chiSquareFromHistogram(unequal).probability < 1e-6);
});

test("pairs with tiny expected counts are left out", () => {
  const histogram = new Float64Array(256);
  histogram[0] = 9;
  histogram[1] = 0;
  const result = chiSquareFromHistogram(histogram);
  assert.equal(result.dof, 0);
  assert.equal(result.probability, 0);
});

test("the growing curve and the windows have one point per step", () => {
  const cover = makeCover(200, 150);
  const curve = chiSquareCurve(cover);
  const windows = chiSquareWindows(cover, 50);
  assert.equal(curve.length, 100);
  assert.equal(curve[99].portion, 1);
  assert.equal(windows.length, 50);
  assert.equal(windows[49].portion, 1);
});

test("a clean cover is not suspicious", () => {
  assert.equal(attack(makeCover(400, 300)).suspicious, false);
});

test("half filled with random data, the verdict finds the end of the message", async () => {
  const cover = makeCover(400, 300);
  const { pixels } = await hide(cover, randomFiller(cover, 0.5), { type: TYPE_RANDOM });
  const result = attack(pixels);
  assert.ok(result.curve[0].probability > 0.9);
  assert.ok(result.curve[99].probability < 0.05);
  assert.equal(result.suspicious, true);
  assert.ok(Math.abs(result.endPortion - 0.5) <= 0.02, `end at ${result.endPortion}`);
});

test("a full image stays suspicious to the end", async () => {
  const cover = makeCover(400, 300);
  const { pixels } = await hide(cover, randomFiller(cover, 1), { type: TYPE_RANDOM });
  const result = attack(pixels);
  assert.equal(result.suspicious, true);
  assert.equal(result.endPortion, 1);
});

test("a short text is too small for the attack to notice", async () => {
  const cover = makeCover(400, 300);
  const { pixels } = await hide(cover, textToBytes("The cake is a lie."));
  assert.equal(attack(pixels).suspicious, false);
});

test("the verdict forgives a single clean step inside the run", () => {
  const curve = [{ portion: 0.25, probability: 1 }];
  const windows = [0.99, 0.1, 0.95, 0.01, 0.0].map((probability, i) => ({ portion: (i + 1) / 5, probability }));
  assert.deepEqual(verdict(curve, windows), { suspicious: true, endPortion: 0.6 });
  assert.deepEqual(verdict([{ portion: 1, probability: 0.1 }], windows), { suspicious: false, endPortion: 0 });
});

test("RS analysis gives no rate for an image without opaque groups", () => {
  assert.deepEqual(rsAnalysis(new Uint8ClampedArray(64), 4, 4), { rate: 0 });
});

test("RS analysis stays between 0 and 1", () => {
  const cover = makeCover(64, 48);
  const { rate } = rsAnalysis(cover, 64, 48);
  assert.ok(rate >= 0 && rate <= 1);
});
