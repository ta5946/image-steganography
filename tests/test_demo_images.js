/**
 * Checks the attacks on the bundled PNG demo images, which are real photos rather than
 * synthetic covers. The JPEG demo images are checked in the browser tests.
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { hide, extract, randomFiller, textToBytes, opaqueSlots, TYPE_RANDOM } from "../src/stego.js";
import { chiSquareCurve, chiSquareWindows, verdict, mse, psnr, ssim, rsAnalysis, RS_SUSPICIOUS } from "../src/analysis.js";
import { readPng } from "./png.js";
import { FAST } from "./helpers.js";

const folder = new URL("../assets/images/", import.meta.url);
const names = readdirSync(folder).filter((name) => name.endsWith(".png"));

/** Runs the full chi-square attack and returns the verdict. */
function attack(pixels) {
  return verdict(chiSquareCurve(pixels), chiSquareWindows(pixels));
}

test("there are PNG demo images to test", () => {
  assert.ok(names.length >= 2);
});

for (const name of names) {
  const { pixels: cover, width, height } = readPng(new URL(name, folder));

  test(`${name}: the clean image gives no false alarm`, () => {
    assert.equal(attack(cover).suspicious, false);
  });

  test(`${name}: half of the capacity in scan order is caught and its end found`, async () => {
    const { pixels } = await hide(cover, randomFiller(cover, 0.5), { type: TYPE_RANDOM });
    const result = attack(pixels);
    assert.equal(result.suspicious, true);
    assert.ok(Math.abs(result.endPortion - 0.5) <= 0.03, `end at ${result.endPortion}`);
  });

  test(`${name}: LSB matching of half the capacity is not caught`, async () => {
    const { pixels } = await hide(cover, randomFiller(cover, 0.5), { type: TYPE_RANDOM, matching: true });
    assert.equal(attack(pixels).suspicious, false);
  });

  test(`${name}: randomized embedding of half the capacity is not caught, of all of it is`, async () => {
    const options = { type: TYPE_RANDOM, password: "dragon", randomized: true, iterations: FAST };
    const half = await hide(cover, randomFiller(cover, 0.5, { encrypted: true }), options);
    assert.equal(attack(half.pixels).suspicious, false);
    const full = await hide(cover, randomFiller(cover, 1, { encrypted: true }), options);
    assert.equal(attack(full.pixels).suspicious, true);
  });

  test(`${name}: RS analysis sees no hidden bits in the clean image or after LSB matching`, async () => {
    assert.ok(rsAnalysis(cover, width, height).rate < RS_SUSPICIOUS / 2);
    const { pixels } = await hide(cover, randomFiller(cover, 0.5), { type: TYPE_RANDOM, matching: true });
    assert.ok(rsAnalysis(pixels, width, height).rate < RS_SUSPICIOUS / 2);
  });

  test(`${name}: RS analysis estimates the share of randomized embedding`, async () => {
    for (const share of [0.25, 0.5]) {
      const { pixels } = await hide(cover, randomFiller(cover, share, { encrypted: true }), {
        type: TYPE_RANDOM, password: "dragon", randomized: true, iterations: FAST,
      });
      const { rate } = rsAnalysis(pixels, width, height);
      assert.ok(Math.abs(rate - share) < 0.1, `estimated ${rate} for ${share}`);
    }
  });

  test(`${name}: a text survives the round trip with a PSNR far above 40 dB`, async () => {
    const message = "Meet me under the Wawel dragon at nine.";
    const { pixels } = await hide(cover, textToBytes(message), { password: "dragon", iterations: FAST });
    assert.equal((await extract(pixels, { password: "dragon", iterations: FAST })).text, message);
    assert.ok(psnr(mse(cover, pixels)) > 60);
    assert.ok(ssim(cover, pixels, width, height) > 0.9999);
    assert.ok(opaqueSlots(cover).length > 0);
  });
}
