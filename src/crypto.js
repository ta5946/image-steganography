/**
 * Password based encryption with AES-GCM and key derivation with PBKDF2,
 * both from the Web Crypto API, which browsers and Node 22 share.
 */

export const SALT_BYTES = 16;
export const IV_BYTES = 12;
export const TAG_BYTES = 16;
/** Bytes that encryption adds to a message: salt, initialization vector and tag. */
export const OVERHEAD_BYTES = SALT_BYTES + IV_BYTES + TAG_BYTES;
export const DEFAULT_ITERATIONS = 600_000;

const SHUFFLE_SALT = new TextEncoder().encode("image-steganography/shuffle/v1");

/** Raised when decryption fails, which almost always means a wrong password. */
export class WrongPasswordError extends Error {
  constructor() {
    super("Wrong password");
    this.name = "WrongPasswordError";
  }
}

/** Derives an AES-GCM key from a password and salt with PBKDF2-HMAC-SHA-256. */
async function deriveKey(password, salt, iterations) {
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypts bytes with a password.
 * Returns salt | IV | ciphertext with tag, which is OVERHEAD_BYTES longer than the input.
 */
export async function encrypt(bytes, password, iterations = DEFAULT_ITERATIONS) {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt, iterations);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes));
  const out = new Uint8Array(SALT_BYTES + IV_BYTES + ciphertext.length);
  out.set(salt, 0);
  out.set(iv, SALT_BYTES);
  out.set(ciphertext, SALT_BYTES + IV_BYTES);
  return out;
}

/**
 * Decrypts the output of encrypt().
 * Throws WrongPasswordError when the authentication tag does not match.
 */
export async function decrypt(blob, password, iterations = DEFAULT_ITERATIONS) {
  if (blob.length < OVERHEAD_BYTES) throw new WrongPasswordError();
  const salt = blob.subarray(0, SALT_BYTES);
  const iv = blob.subarray(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const ciphertext = blob.subarray(SALT_BYTES + IV_BYTES);
  const key = await deriveKey(password, salt, iterations);
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext));
  } catch {
    throw new WrongPasswordError();
  }
}

/**
 * Derives a 128 bit seed for the pixel shuffle of randomized embedding.
 * It uses a fixed salt of the app, so it is independent of the AES key.
 */
export async function shuffleSeed(password, iterations = DEFAULT_ITERATIONS) {
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: SHUFFLE_SALT, iterations }, material, 128,
  );
  return new Uint32Array(bits);
}
