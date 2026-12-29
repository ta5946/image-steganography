import { test } from "node:test";
import assert from "node:assert/strict";
import { encrypt, decrypt, shuffleSeed, WrongPasswordError, OVERHEAD_BYTES } from "../src/crypto.js";
import { FAST } from "./helpers.js";

const message = new TextEncoder().encode("Meet me under the Wawel dragon at nine.");

test("encryption round trip returns the original bytes", async () => {
  const blob = await encrypt(message, "dragon", FAST);
  assert.deepEqual(await decrypt(blob, "dragon", FAST), message);
});

test("encryption adds exactly the overhead of salt, IV and tag", async () => {
  const blob = await encrypt(message, "dragon", FAST);
  assert.equal(OVERHEAD_BYTES, 44);
  assert.equal(blob.length, message.length + OVERHEAD_BYTES);
});

test("the same message encrypts differently every time", async () => {
  const a = await encrypt(message, "dragon", FAST);
  const b = await encrypt(message, "dragon", FAST);
  assert.notDeepEqual(a, b);
});

test("a wrong password raises WrongPasswordError", async () => {
  const blob = await encrypt(message, "dragon", FAST);
  await assert.rejects(decrypt(blob, "wawel", FAST), WrongPasswordError);
});

test("a changed byte in the ciphertext is detected", async () => {
  const blob = await encrypt(message, "dragon", FAST);
  blob[blob.length - 1] ^= 1;
  await assert.rejects(decrypt(blob, "dragon", FAST), WrongPasswordError);
});

test("a too short blob raises WrongPasswordError", async () => {
  await assert.rejects(decrypt(new Uint8Array(10), "dragon", FAST), WrongPasswordError);
});

test("the shuffle seed depends only on the password", async () => {
  const a = await shuffleSeed("dragon", FAST);
  const b = await shuffleSeed("dragon", FAST);
  const c = await shuffleSeed("wawel", FAST);
  assert.equal(a.length, 4);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});
