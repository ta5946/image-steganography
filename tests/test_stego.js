import { test } from "node:test";
import assert from "node:assert/strict";
import {
  opaqueSlots, capacityBytes, messageCapacity, buildHeader, parseHeader, makeFlags,
  writeBits, readBytes, hide, extract, randomFiller, textToBytes, bytesToText,
  ShuffledOrder, SequentialOrder, DecoyOrder, CapacityError, hideWithDecoy, decoyCapacity, hideImage, imageArea,
  HEADER_BYTES, TYPE_TEXT, TYPE_RANDOM, TYPE_IMAGE,
} from "../src/stego.js";
import { OVERHEAD_BYTES } from "../src/crypto.js";
import { makeCover, fixedRandom, FAST } from "./helpers.js";

const text = "The cake is a lie. Žaba čaka ščuka, zażółć gęślą jaźń 🙂";

test("only fully opaque pixels provide slots", () => {
  const pixels = new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 254, 7, 8, 9, 255]);
  assert.deepEqual([...opaqueSlots(pixels)], [0, 1, 2, 8, 9, 10]);
});

test("capacity counts 3 bits per opaque pixel and subtracts header and encryption", () => {
  const pixels = makeCover(100, 80);
  assert.equal(capacityBytes(pixels), Math.floor((100 * 80 * 3) / 8));
  assert.equal(messageCapacity(pixels), capacityBytes(pixels) - HEADER_BYTES);
  assert.equal(messageCapacity(pixels, { encrypted: true }), capacityBytes(pixels) - HEADER_BYTES - OVERHEAD_BYTES);
});

test("the header stores signature, version, flags and length", () => {
  const header = buildHeader(makeFlags({ encrypted: true, type: TYPE_RANDOM }), 123456);
  assert.equal(header.length, HEADER_BYTES);
  assert.deepEqual(parseHeader(header), { version: 1, encrypted: true, type: TYPE_RANDOM, length: 123456 });
});

test("a header with a wrong signature or version is rejected", () => {
  const header = buildHeader(0, 10);
  assert.equal(parseHeader(Uint8Array.from([0, ...header.slice(1)])), null);
  const wrongVersion = header.slice();
  wrongVersion[2] = 99;
  assert.equal(parseHeader(wrongVersion), null);
  assert.equal(parseHeader(new Uint8Array(3)), null);
});

test("bits are written most significant first and read back", () => {
  const pixels = new Uint8ClampedArray(64).fill(100);
  const positions = Uint32Array.from({ length: 16 }, (_, i) => i);
  writeBits(pixels, positions, Uint8Array.from([0b10110001, 0xff]));
  assert.deepEqual([...pixels.slice(0, 8)], [101, 100, 101, 101, 100, 100, 100, 101]);
  assert.deepEqual([...readBytes(pixels, positions, 2)], [0b10110001, 0xff]);
});

test("replacement changes each value by at most 1 and only where needed", () => {
  const pixels = makeCover();
  const before = pixels.slice();
  const positions = opaqueSlots(pixels).subarray(0, 800);
  const bytes = randomFiller(pixels, 0.01).subarray(0, 100);
  const changed = writeBits(pixels, positions, bytes);
  let differing = 0;
  for (let i = 0; i < pixels.length; i++) {
    assert.ok(Math.abs(pixels[i] - before[i]) <= 1);
    if (pixels[i] !== before[i]) differing++;
  }
  assert.equal(differing, changed);
  for (let i = positions[positions.length - 1] + 1; i < pixels.length; i++) assert.equal(pixels[i], before[i]);
});

test("LSB matching moves values by ±1, stays in range and still reads back", () => {
  const pixels = new Uint8ClampedArray([0, 255, 0, 255, 10, 11, 12, 13]);
  const positions = Uint32Array.from({ length: 8 }, (_, i) => i);
  writeBits(pixels, positions, Uint8Array.from([0b11001010]), { matching: true, random: fixedRandom() });
  assert.deepEqual([...pixels.slice(0, 4)], [1, 255, 0, 254]);
  assert.deepEqual([...readBytes(pixels, positions, 1)], [0b11001010]);
});

test("the second bit plane can be written and read without touching the first", () => {
  const pixels = new Uint8ClampedArray(16).fill(0b101);
  const positions = Uint32Array.from({ length: 8 }, (_, i) => i);
  writeBits(pixels, positions, Uint8Array.from([0b10000000]), { plane: 1 });
  assert.deepEqual([...readBytes(pixels, positions, 1, { plane: 1 })], [0b10000000]);
  for (let i = 0; i < 8; i++) assert.equal(pixels[i] & 1, 1);
});

test("the shuffled order is a seeded permutation of the slots", () => {
  const slots = Uint32Array.from({ length: 1000 }, (_, i) => i * 3);
  const a = new ShuffledOrder(slots, [1, 2, 3, 4]);
  const first = a.take(10);
  const rest = a.take(5000);
  const all = [...first, ...rest].sort((x, y) => x - y);
  assert.deepEqual(all, [...slots]);
  const b = new ShuffledOrder(slots, [1, 2, 3, 4]);
  assert.deepEqual(b.take(10), first);
  const c = new ShuffledOrder(slots, [4, 3, 2, 1]);
  assert.notDeepEqual(c.take(10), first);
  assert.deepEqual([...new SequentialOrder(slots).take(3)], [0, 3, 6]);
});

test("UTF-8 text with Slovenian, Polish letters and an emoji survives", () => {
  assert.equal(bytesToText(textToBytes(text)), text);
  assert.equal(bytesToText(Uint8Array.from([0xff, 0xfe])), null);
});

test("round trip without a password", async () => {
  const cover = makeCover();
  const { pixels } = await hide(cover, textToBytes(text));
  const result = await extract(pixels);
  assert.equal(result.status, "message");
  assert.equal(result.text, text);
  assert.equal(result.encrypted, false);
  assert.equal(result.type, TYPE_TEXT);
});

test("hiding leaves the cover untouched and changes only the used values", async () => {
  const cover = makeCover();
  const copy = cover.slice();
  const { pixels, bytesWritten } = await hide(cover, textToBytes(text));
  assert.deepEqual(cover, copy);
  const used = opaqueSlots(cover)[bytesWritten * 8 - 1];
  for (let i = used + 1; i < cover.length; i++) assert.equal(pixels[i], cover[i]);
});

test("round trip with a password, and the password states", async () => {
  const cover = makeCover();
  const { pixels } = await hide(cover, textToBytes(text), { password: "dragon", iterations: FAST });
  const ok = await extract(pixels, { password: "dragon", iterations: FAST });
  assert.equal(ok.status, "message");
  assert.equal(ok.text, text);
  assert.equal(ok.encrypted, true);
  assert.equal((await extract(pixels, { iterations: FAST })).status, "needs_password");
  assert.equal((await extract(pixels, { password: "wawel", iterations: FAST })).status, "wrong_password");
});

test("round trip with randomized embedding", async () => {
  const cover = makeCover();
  const { pixels } = await hide(cover, textToBytes(text), { password: "dragon", randomized: true, iterations: FAST });
  const ok = await extract(pixels, { password: "dragon", iterations: FAST });
  assert.equal(ok.status, "message");
  assert.equal(ok.randomized, true);
  assert.equal(ok.text, text);
  assert.equal((await extract(pixels, { iterations: FAST })).status, "no_message");
  assert.equal((await extract(pixels, { password: "wawel", iterations: FAST })).status, "no_message");
});

test("randomized embedding needs a password", async () => {
  await assert.rejects(hide(makeCover(), textToBytes("x"), { randomized: true }));
});

test("round trip with LSB matching", async () => {
  const cover = makeCover();
  const { pixels } = await hide(cover, textToBytes(text), { matching: true, random: fixedRandom(3) });
  assert.equal((await extract(pixels)).text, text);
});

test("a clean image has no message", async () => {
  assert.deepEqual(await extract(makeCover()), { status: "no_message" });
  assert.deepEqual(await extract(new Uint8ClampedArray(400)), { status: "no_message" });
});

test("a message that is too long raises CapacityError", async () => {
  const cover = makeCover(10, 10);
  await assert.rejects(hide(cover, new Uint8Array(100)), CapacityError);
  const fits = messageCapacity(cover);
  await hide(cover, new Uint8Array(fits));
  await assert.rejects(hide(cover, new Uint8Array(fits + 1)), CapacityError);
});

test("semi-transparent pixels are skipped and stay unchanged", async () => {
  const cover = makeCover(40, 40);
  for (let i = 3; i < cover.length; i += 32) cover[i] = 128;
  const { pixels } = await hide(cover, textToBytes(text));
  for (let i = 0; i < cover.length; i += 4) {
    if (cover[i + 3] !== 255) assert.deepEqual(pixels.slice(i, i + 4), cover.slice(i, i + 4));
  }
  assert.equal((await extract(pixels)).text, text);
});

test("random filler fills the given share of the capacity and reads back", async () => {
  const cover = makeCover();
  for (const share of [0.25, 0.5, 1]) {
    const filler = randomFiller(cover, share);
    assert.equal(filler.length + HEADER_BYTES, Math.floor(capacityBytes(cover) * share));
    const { pixels } = await hide(cover, filler, { type: TYPE_RANDOM });
    const result = await extract(pixels);
    assert.equal(result.type, TYPE_RANDOM);
    assert.deepEqual(result.bytes, filler);
  }
});

test("the decoy order uses red for even and blue for odd pixel numbers, skipping transparent pixels", () => {
  const pixels = makeCover(20, 10);
  pixels[3] = 0;
  const positions = new DecoyOrder(pixels, [5, 6, 7, 8]).take(199);
  const unique = new Set(positions);
  assert.equal(unique.size, 199);
  for (const position of positions) {
    const pixel = Math.floor(position / 4);
    assert.notEqual(pixel, 0);
    assert.equal(position % 4, pixel % 2 === 0 ? 0 : 2);
  }
});

test("false steganography: anyone reads the decoy, the password reveals the real message", async () => {
  const cover = makeCover();
  const { pixels } = await hideWithDecoy(cover, textToBytes(text), textToBytes("Shopping list: milk, eggs."), {
    password: "dragon", iterations: FAST,
  });
  const plain = await extract(pixels, { iterations: FAST });
  assert.equal(plain.text, "Shopping list: milk, eggs.");
  assert.equal(plain.encrypted, false);
  const real = await extract(pixels, { password: "dragon", iterations: FAST });
  assert.equal(real.text, text);
  assert.equal(real.encrypted, true);
  assert.equal(real.decoy, "Shopping list: milk, eggs.");
  const wrong = await extract(pixels, { password: "wawel", iterations: FAST });
  assert.equal(wrong.text, "Shopping list: milk, eggs.");
  assert.equal(wrong.decoy, undefined);
});

test("false steganography keeps the lowest bits for the decoy and changes values by at most 3", async () => {
  const cover = makeCover();
  const decoy = textToBytes("Shopping list: milk, eggs.");
  const { pixels } = await hideWithDecoy(cover, textToBytes(text), decoy, { password: "dragon", iterations: FAST });
  const decoyOnly = (await hide(cover, decoy)).pixels;
  for (let i = 0; i < cover.length; i++) {
    assert.equal(pixels[i] & 1, decoyOnly[i] & 1);
    assert.ok(Math.abs(pixels[i] - cover[i]) <= 3);
  }
});

test("false steganography needs a password and room for the real message", async () => {
  const cover = makeCover(20, 20);
  await assert.rejects(hideWithDecoy(cover, textToBytes(text), textToBytes("x"), {}));
  await assert.rejects(hideWithDecoy(cover, new Uint8Array(decoyCapacity(cover)), textToBytes("x"), {
    password: "dragon", iterations: FAST,
  }), CapacityError);
});

test("image in image: the hidden image comes back with its top 4 bits", async () => {
  const cover = makeCover(60, 50);
  const hidden = makeCover(20, 15, 9);
  const { pixels } = hideImage(cover, 60, hidden, 20, 15);
  const result = await extract(pixels, { width: 60 });
  assert.equal(result.status, "message");
  assert.equal(result.type, TYPE_IMAGE);
  assert.equal(result.image.width, 20);
  assert.equal(result.image.height, 15);
  for (let i = 0; i < 20 * 15 * 4; i++) {
    if (i % 4 === 3) assert.equal(result.image.pixels[i], 255);
    else assert.equal(result.image.pixels[i] >> 4, hidden[i] >> 4);
  }
});

test("image in image places each hidden pixel at the same spot, below the header row", () => {
  const cover = makeCover(60, 50);
  const hidden = makeCover(20, 15, 9);
  const { pixels } = hideImage(cover, 60, hidden, 20, 15);
  for (let y = 0; y < 50; y++) {
    for (let x = 0; x < 60; x++) {
      for (let c = 0; c < 4; c++) {
        const index = (y * 60 + x) * 4 + c;
        assert.equal(pixels[index] >> 4, cover[index] >> 4);
        const inside = y >= 1 && y <= 15 && x < 20 && c < 3;
        if (inside) assert.equal(pixels[index] & 15, hidden[((y - 1) * 20 + x) * 4 + c] >> 4);
        else if (y > 0) assert.equal(pixels[index], cover[index]);
      }
    }
  }
});

test("image in image refuses a hidden image larger than the area below the header", async () => {
  const cover = makeCover(20, 20);
  assert.deepEqual(imageArea(cover, 20), { width: 20, height: 18 });
  assert.throws(() => hideImage(cover, 20, new Uint8ClampedArray(21 * 10 * 4), 21, 10), CapacityError);
  assert.throws(() => hideImage(cover, 20, new Uint8ClampedArray(20 * 19 * 4), 20, 19), CapacityError);
  const { pixels } = hideImage(cover, 20, makeCover(20, 18, 9), 20, 18);
  assert.equal((await extract(pixels, { width: 20 })).image.height, 18);
  assert.deepEqual(await extract(pixels), { status: "no_message" });
});
