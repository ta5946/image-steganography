/**
 * Hiding and extraction with least significant bit (LSB) embedding.
 *
 * All functions work on RGBA pixel arrays (Uint8ClampedArray, 4 values per pixel),
 * without the canvas or the page, so Node can test them.
 */

import { encrypt, decrypt, shuffleSeed, OVERHEAD_BYTES, WrongPasswordError } from "./crypto.js";

export const SIGNATURE = [0x53, 0x54]; // "ST"
export const VERSION = 1;
export const HEADER_BYTES = 8;

export const FLAG_ENCRYPTED = 0b001;
export const TYPE_TEXT = 0;
export const TYPE_IMAGE = 1;
export const TYPE_RANDOM = 2;

/** Raised when a message does not fit into the image. */
export class CapacityError extends Error {
  constructor(needed, available) {
    super(`The message needs ${needed} bytes, but the image holds only ${available}`);
    this.name = "CapacityError";
    this.needed = needed;
    this.available = available;
  }
}

/**
 * Lists the red, green and blue value positions of all fully opaque pixels in scan order.
 * Semi-transparent pixels are skipped, because the canvas rounds their color values.
 */
export function opaqueSlots(pixels) {
  let opaque = 0;
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] === 255) opaque++;
  const slots = new Uint32Array(opaque * 3);
  let k = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] !== 255) continue;
    slots[k++] = i;
    slots[k++] = i + 1;
    slots[k++] = i + 2;
  }
  return slots;
}

/** Number of whole bytes the opaque pixels can hold, header included. */
export function capacityBytes(pixels) {
  return Math.floor(opaqueSlots(pixels).length / 8);
}

/** Number of message bytes that fit after the header and the optional encryption overhead. */
export function messageCapacity(pixels, { encrypted = false } = {}) {
  return Math.max(0, capacityBytes(pixels) - HEADER_BYTES - (encrypted ? OVERHEAD_BYTES : 0));
}

/** Builds the 8 byte header: signature, version, flags and the payload length in bytes. */
export function buildHeader(flags, length) {
  const header = new Uint8Array(HEADER_BYTES);
  header.set(SIGNATURE, 0);
  header[2] = VERSION;
  header[3] = flags;
  new DataView(header.buffer).setUint32(4, length);
  return header;
}

/** Parses a header, or returns null when the signature or version does not match. */
export function parseHeader(bytes) {
  if (bytes.length < HEADER_BYTES) return null;
  if (bytes[0] !== SIGNATURE[0] || bytes[1] !== SIGNATURE[1] || bytes[2] !== VERSION) return null;
  const flags = bytes[3];
  return {
    version: bytes[2],
    encrypted: (flags & FLAG_ENCRYPTED) !== 0,
    type: (flags >> 1) & 0b11,
    length: new DataView(bytes.buffer, bytes.byteOffset, HEADER_BYTES).getUint32(4),
  };
}

/** Combines the encryption flag and payload type into one flags byte. */
export function makeFlags({ encrypted = false, type = TYPE_TEXT } = {}) {
  return (encrypted ? FLAG_ENCRYPTED : 0) | (type << 1);
}

/** Small seeded random generator (sfc32), so the same password gives the same shuffle. */
export function seededRandom([a, b, c, d]) {
  return function next() {
    a |= 0; b |= 0; c |= 0; d |= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

/**
 * Hands out value positions in a random order chosen by a seed,
 * with a partial Fisher-Yates shuffle that only shuffles as far as needed.
 */
export class ShuffledOrder {
  constructor(slots, seed) {
    this.slots = Uint32Array.from(slots);
    this.random = seededRandom(seed);
    this.used = 0;
  }

  /** Returns the next n positions. */
  take(n) {
    const { slots } = this;
    const end = Math.min(slots.length, this.used + n);
    for (let i = this.used; i < end; i++) {
      const j = i + Math.floor(this.random() * (slots.length - i));
      const tmp = slots[i];
      slots[i] = slots[j];
      slots[j] = tmp;
    }
    const out = slots.slice(this.used, end);
    this.used = end;
    return out;
  }
}

/** Hands out value positions in scan order. */
export class SequentialOrder {
  constructor(slots) {
    this.slots = slots;
    this.used = 0;
  }

  /** Returns the next n positions. */
  take(n) {
    const out = this.slots.subarray(this.used, Math.min(this.slots.length, this.used + n));
    this.used += out.length;
    return out;
  }
}

/**
 * Hands out value positions for the real message of false steganography, after Ogiela and Koptyra:
 * fully opaque pixels in an order chosen by a seed, where an even pixel number uses red and an odd
 * one uses blue. The real message goes into the second lowest bit of these values.
 */
export class DecoyOrder {
  constructor(pixels, seed) {
    const bases = [];
    for (let i = 0; i < pixels.length; i += 4) if (pixels[i + 3] === 255) bases.push(i);
    this.order = new ShuffledOrder(bases, seed);
  }

  /** Returns the next n positions. */
  take(n) {
    return this.order.take(n).map((base) => base + ((base / 4) % 2 === 0 ? 0 : 2));
  }
}

/**
 * Writes bytes into the given positions, most significant bit first.
 * With matching, a value that needs a different last bit moves by ±1 at random,
 * instead of having its last bit replaced. Returns the number of changed values.
 */
export function writeBits(pixels, positions, bytes, { matching = false, random = Math.random, plane = 0 } = {}) {
  const mask = 1 << plane;
  let changed = 0;
  for (let k = 0; k < bytes.length * 8; k++) {
    const bit = (bytes[k >> 3] >> (7 - (k & 7))) & 1;
    const index = positions[k];
    const value = pixels[index];
    if (((value & mask) !== 0 ? 1 : 0) === bit) continue;
    if (matching && plane === 0) {
      if (value === 0) pixels[index] = 1;
      else if (value === 255) pixels[index] = 254;
      else pixels[index] = value + (random() < 0.5 ? -1 : 1);
    } else {
      pixels[index] = value ^ mask;
    }
    changed++;
  }
  return changed;
}

/** Reads n bytes from the given positions, most significant bit first. */
export function readBytes(pixels, positions, n, { plane = 0 } = {}) {
  const out = new Uint8Array(n);
  for (let k = 0; k < n * 8; k++) {
    const bit = (pixels[positions[k]] >> plane) & 1;
    out[k >> 3] |= bit << (7 - (k & 7));
  }
  return out;
}

/** Turns text into UTF-8 bytes. */
export function textToBytes(text) {
  return new TextEncoder().encode(text);
}

/** Turns UTF-8 bytes into text, or returns null when the bytes are not valid UTF-8. */
export function bytesToText(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

/**
 * Hides a payload in a copy of the pixels and returns the stego pixels.
 *
 * With a password the payload is encrypted first. Randomized embedding needs a password,
 * which then also chooses the order of the positions. Matching selects LSB matching.
 */
export async function hide(pixels, payload, {
  type = TYPE_TEXT, password = "", randomized = false, matching = false, iterations, random,
} = {}) {
  if (randomized && !password) throw new Error("Randomized embedding needs a password");
  const encrypted = password !== "";
  const body = encrypted ? await encrypt(payload, password, iterations) : payload;
  const bytes = new Uint8Array(HEADER_BYTES + body.length);
  bytes.set(buildHeader(makeFlags({ encrypted, type }), body.length), 0);
  bytes.set(body, HEADER_BYTES);

  const slots = opaqueSlots(pixels);
  const available = Math.floor(slots.length / 8);
  if (bytes.length > available) throw new CapacityError(bytes.length, available);

  const order = randomized
    ? new ShuffledOrder(slots, await shuffleSeed(password, iterations))
    : new SequentialOrder(slots);
  const out = new Uint8ClampedArray(pixels);
  const changed = writeBits(out, order.take(bytes.length * 8), bytes, { matching, random });
  return { pixels: out, bytesWritten: bytes.length, changed };
}

/**
 * False steganography after Ogiela and Koptyra: hides a decoy message that anyone can read
 * in the lowest bits in scan order, and the real, encrypted message in the second lowest bit
 * of red or blue values at pixels chosen by the password. An attacker who finds the decoy
 * has no reason to look further, and the decoy does not reveal where the real message is.
 */
export async function hideWithDecoy(pixels, payload, decoy, { password, iterations } = {}) {
  if (!password) throw new Error("The real message behind a decoy needs a password");
  const body = await encrypt(payload, password, iterations);
  const bytes = new Uint8Array(HEADER_BYTES + body.length);
  bytes.set(buildHeader(makeFlags({ encrypted: true, type: TYPE_TEXT }), body.length), 0);
  bytes.set(body, HEADER_BYTES);
  const opaquePixels = opaqueSlots(pixels).length / 3;
  if (bytes.length * 8 > opaquePixels) throw new CapacityError(bytes.length, Math.floor(opaquePixels / 8));

  const first = await hide(pixels, decoy);
  const order = new DecoyOrder(pixels, await shuffleSeed(password, iterations));
  const changed = writeBits(first.pixels, order.take(bytes.length * 8), bytes, { plane: 1 });
  return { pixels: first.pixels, bytesWritten: first.bytesWritten + bytes.length, changed: first.changed + changed };
}

/** Number of real message bytes that fit behind a decoy, header and encryption included. */
export function decoyCapacity(pixels) {
  return Math.floor(opaqueSlots(pixels).length / 3 / 8);
}

/** Bits of each value of a hidden image that image in image keeps. */
export const IMAGE_BITS = 4;
/** Value positions that the header and the size of a hidden image take, one bit each. */
const IMAGE_HEADER_SLOTS = (HEADER_BYTES + 4) * 8;

/** First row below the header of image in image, or the height when the header does not fit. */
function imageTop(pixels, width) {
  const slots = opaqueSlots(pixels);
  const height = pixels.length / 4 / width;
  if (slots.length < IMAGE_HEADER_SLOTS) return height;
  return Math.floor(slots[IMAGE_HEADER_SLOTS - 1] / 4 / width) + 1;
}

/** Largest width and height of a hidden image that fits into a cover with image in image. */
export function imageArea(pixels, width) {
  return { width, height: pixels.length / 4 / width - imageTop(pixels, width) };
}

/**
 * Image in image, after the "Hiding an image inside another" reference: the top 4 bits of every
 * red, green and blue value of the hidden image replace the lowest 4 bits of the cover value
 * at the same position, so the hidden image stays aligned with the cover pixel for pixel.
 * The header and the width and height of the hidden image come first, one bit per value
 * in the top rows as usual, and the hidden image starts on the row below them.
 * Transparent cover pixels are skipped, as everywhere else.
 */
export function hideImage(pixels, coverWidth, hidden, width, height) {
  const area = imageArea(pixels, coverWidth);
  if (width > area.width || height > area.height) throw new CapacityError(width * height, area.width * area.height);
  const out = new Uint8ClampedArray(pixels);
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint16(0, width);
  new DataView(size.buffer).setUint16(2, height);
  const head = new Uint8Array(HEADER_BYTES + 4);
  head.set(buildHeader(makeFlags({ type: TYPE_IMAGE }), 4), 0);
  head.set(size, HEADER_BYTES);
  let changed = writeBits(out, opaqueSlots(pixels), head);
  const top = imageTop(pixels, coverWidth);
  const low = (1 << IMAGE_BITS) - 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = ((top + y) * coverWidth + x) * 4;
      if (out[index + 3] !== 255) continue;
      for (let c = 0; c < 3; c++) {
        const value = (out[index + c] & ~low) | (hidden[(y * width + x) * 4 + c] >> (8 - IMAGE_BITS));
        if (value !== out[index + c]) changed++;
        out[index + c] = value;
      }
    }
  }
  return { pixels: out, bytesWritten: head.length + Math.ceil((width * height * 3 * IMAGE_BITS) / 8), changed };
}

/** Reads the hidden image of image in image, or returns null when its size does not fit. */
function readHiddenImage(pixels, coverWidth, size) {
  const view = new DataView(size.buffer, size.byteOffset, 4);
  const width = view.getUint16(0);
  const height = view.getUint16(2);
  if (!coverWidth) return null;
  const area = imageArea(pixels, coverWidth);
  if (!width || !height || width > area.width || height > area.height) return null;
  const top = imageTop(pixels, coverWidth);
  const out = new Uint8ClampedArray(width * height * 4);
  const low = (1 << IMAGE_BITS) - 1;
  const middle = 1 << (7 - IMAGE_BITS);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = ((top + y) * coverWidth + x) * 4;
      const target = (y * width + x) * 4;
      if (pixels[index + 3] !== 255) continue;
      for (let c = 0; c < 3; c++) out[target + c] = ((pixels[index + c] & low) << (8 - IMAGE_BITS)) | middle;
      out[target + 3] = 255;
    }
  }
  return { width, height, pixels: out };
}

/** Reads a header and payload from an order of positions, or returns null without a valid header. */
function readFrom(pixels, order, capacity, plane = 0) {
  const header = parseHeader(readBytes(pixels, order.take(HEADER_BYTES * 8), HEADER_BYTES, { plane }));
  if (!header || header.length === 0 || header.length > capacity - HEADER_BYTES) return null;
  return { ...header, body: readBytes(pixels, order.take(header.length * 8), header.length, { plane }) };
}

/**
 * Extracts a hidden payload.
 *
 * Returns an object whose status is one of:
 * - "message": found, with version, type, encrypted and length from the header, randomized, bytes, text (for text payloads),
 *   image (width, height and pixels, for image in image, which needs the width of the image)
 *   and decoy (the decoy text, when the real message sat behind one),
 * - "no_message": no valid header,
 * - "needs_password": an encrypted message without a password, with its version, type and length,
 * - "wrong_password": decryption failed, with the version, type and length of the message.
 */
export async function extract(pixels, { password = "", width, iterations } = {}) {
  const slots = opaqueSlots(pixels);
  const capacity = Math.floor(slots.length / 8);

  let found = readFrom(pixels, new SequentialOrder(slots), capacity);
  let randomized = false;
  let decoy = null;
  if (password && (!found || !found.encrypted)) {
    const seed = await shuffleSeed(password, iterations);
    const real = readFrom(pixels, new DecoyOrder(pixels, seed), Math.floor(slots.length / 3 / 8), 1);
    if (real) {
      if (found && found.type === TYPE_TEXT) decoy = bytesToText(found.body);
      found = real;
    } else if (!found) {
      found = readFrom(pixels, new ShuffledOrder(slots, seed), capacity);
      randomized = found !== null;
    }
  }
  if (!found) return { status: "no_message" };

  let bytes = found.body;
  if (found.encrypted) {
    if (!password) return { status: "needs_password", version: found.version, type: found.type, length: found.length };
    try {
      bytes = await decrypt(found.body, password, iterations);
    } catch (error) {
      if (error instanceof WrongPasswordError) {
        return { status: "wrong_password", version: found.version, type: found.type, length: found.length };
      }
      throw error;
    }
  }

  const result = {
    status: "message", version: found.version, type: found.type, encrypted: found.encrypted, randomized, length: found.length, bytes,
  };
  if (decoy !== null) result.decoy = decoy;
  if (found.type === TYPE_IMAGE) {
    result.image = found.encrypted || randomized ? null : readHiddenImage(pixels, width, bytes);
    if (!result.image) return { status: "no_message" };
  }
  if (found.type === TYPE_TEXT) {
    result.text = bytesToText(bytes);
    if (result.text === null) return { status: "no_message" };
  }
  return result;
}

/**
 * Makes random bytes that fill the given share of the capacity, header included,
 * and the encryption overhead too when the filler will be encrypted.
 */
export function randomFiller(pixels, share, { encrypted = false } = {}) {
  const overhead = HEADER_BYTES + (encrypted ? OVERHEAD_BYTES : 0);
  const size = Math.max(1, Math.floor(capacityBytes(pixels) * share) - overhead);
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i += 65536) crypto.getRandomValues(bytes.subarray(i, Math.min(size, i + 65536)));
  return bytes;
}
