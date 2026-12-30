/**
 * Extract tab: Bob loads the stego image, enters the password if one was used
 * and reads the hidden message back.
 */

import { loadImage, drawPixels, formatBytes } from "../image_io.js";
import { extract, TYPE_RANDOM, TYPE_IMAGE } from "../stego.js";
import { onImageDrop, formatNumber } from "./common.js";

/** Sets up the Extract tab. */
export function initExtract(app) {
  const $ = (id) => document.getElementById(id);
  const zone = $("extract-drop");
  const preview = zone.querySelector("canvas");
  const output = $("extract-message");
  const badge = $("extract-badge");
  const button = $("extract-button");
  let image = null;
  let lastText = "";

  /** Shows a loaded stego image in the drop zone. */
  async function setImage(blob, name) {
    try {
      image = await loadImage(blob);
      drawPixels(preview, image.pixels, image.width, image.height);
      preview.hidden = false;
      zone.querySelector(".drop-text").hidden = true;
      $("extract-image-info").textContent = `${name}, ${formatNumber(image.width)} × ${formatNumber(image.height)} px`;
      show("", "", "The hidden message appears here.", true);
    } catch {
      image = null;
      $("extract-image-info").textContent = "This file could not be read as an image.";
    }
    button.disabled = !image;
  }

  /** Shows a result: a badge, its tone and the text in the message box. */
  function show(badgeText, tone, text, isNote = false) {
    badge.hidden = !badgeText;
    badge.textContent = badgeText;
    badge.className = `badge ${tone}`;
    output.replaceChildren();
    const span = document.createElement("span");
    if (isNote) span.className = "note";
    span.textContent = text;
    output.append(span);
  }

  /** Extracts the message and shows one of the possible results. */
  async function run() {
    button.disabled = true;
    $("extract-copy").disabled = true;
    lastText = "";
    show("Working", "", "Reading the hidden bits…", true);
    const password = $("extract-password").value;
    const result = await extract(image.pixels, { password });
    if (result.status === "message" && result.type === TYPE_RANDOM) {
      show("Found · random data", "ok", `${formatBytes(result.bytes.length)} of random data, starting with the bytes above in hex. This is filler from the fill buttons, not a text message.`, true);
      const preview = document.createElement("p");
      preview.className = "bytes";
      preview.textContent = `${[...result.bytes.slice(0, 24)].map((byte) => byte.toString(16).padStart(2, "0")).join(" ")} …`;
      output.prepend(preview);
    } else if (result.status === "message" && result.type === TYPE_IMAGE) {
      const { width, height, pixels } = result.image;
      show("Found · image", "ok", `A hidden image of ${formatNumber(width)} × ${formatNumber(height)} px, with 16 levels per color.`, true);
      const canvas = document.createElement("canvas");
      canvas.className = "hidden-image";
      drawPixels(canvas, pixels, width, height);
      output.prepend(canvas);
    } else if (result.status === "message") {
      const parts = ["Found"];
      if (result.encrypted) parts.push("decrypted");
      if (result.randomized) parts.push("scattered");
      if (result.decoy !== undefined) parts.push("behind a decoy");
      show(parts.join(" · "), "ok", result.text);
      lastText = result.text;
      $("extract-copy").disabled = false;
      if (result.decoy !== undefined) {
        const note = document.createElement("p");
        note.className = "note";
        note.textContent = `Anyone without the password reads only the decoy: “${result.decoy}”`;
        output.append(note);
      }
      if (password && !result.encrypted) {
        const note = document.createElement("p");
        note.className = "note";
        note.textContent = "This message was not encrypted, so it needed no password.";
        output.append(note);
      }
    } else if (result.status === "needs_password") {
      show("Locked", "error", "This message is encrypted. Enter the password to read it.", true);
    } else if (result.status === "wrong_password") {
      show("Wrong password", "error", "Wrong password: the message could not be decrypted.", true);
    } else {
      show("Nothing found", "error", password
        ? "No hidden message found in this image, neither in plain order nor scattered with this password."
        : "No hidden message found in this image.", true);
    }
    button.disabled = false;
  }

  onImageDrop(zone, (file) => setImage(file, file.name));
  $("extract-from-hide").addEventListener("click", () => setImage(app.stego.blob, "stego.png from Hide"));
  app.events.addEventListener("stego", () => { $("extract-from-hide").disabled = false; });
  button.addEventListener("click", run);
  $("extract-copy").addEventListener("click", () => navigator.clipboard?.writeText(lastText));
}
