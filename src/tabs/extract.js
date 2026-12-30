/**
 * Extract tab: Bob loads the stego image, enters the password if one was used
 * and reads the hidden message back.
 */

import { loadImage, drawPixels, formatBytes } from "../image_io.js";
import { extract, TYPE_TEXT, TYPE_RANDOM, TYPE_IMAGE } from "../stego.js";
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

  /** Adds a short note below the result. */
  function addNote(text) {
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = text;
    output.append(note);
    return note;
  }

  /** Adds a line saying what the header of the hidden data told Bob. */
  function showHeader({ type, encrypted, length, image: hidden }) {
    const name = { [TYPE_TEXT]: "text", [TYPE_RANDOM]: "random data", [TYPE_IMAGE]: "an image" }[type];
    const size = type === TYPE_IMAGE
      ? (hidden ? `, ${formatNumber(hidden.width)} × ${formatNumber(hidden.height)} px` : "")
      : `, ${formatBytes(length)}`;
    addNote(`The header says: ${encrypted ? "encrypted " : ""}${name}${size}.`).classList.add("header-note");
  }

  /** Badge text of a found message: its type and how it was hidden. */
  function foundBadge(result) {
    const parts = ["Found", { [TYPE_TEXT]: "text", [TYPE_RANDOM]: "random data", [TYPE_IMAGE]: "image" }[result.type]];
    if (result.encrypted) parts.push("decrypted");
    if (result.randomized) parts.push("scattered");
    if (result.decoy !== undefined) parts.push("behind a decoy");
    return parts.join(" · ");
  }

  /** Extracts the message and shows one of the possible results. */
  async function run() {
    button.disabled = true;
    $("extract-copy").disabled = true;
    lastText = "";
    show("Working", "", "Reading the hidden bits…", true);
    const password = $("extract-password").value;
    const result = await extract(image.pixels, { password, width: image.width });
    if (result.status === "message" && result.type === TYPE_RANDOM) {
      show(foundBadge(result), "ok", "Random data from the fill buttons. The first bytes in hex:", true);
      const preview = document.createElement("p");
      preview.className = "bytes";
      preview.textContent = `${[...result.bytes.slice(0, 24)].map((byte) => byte.toString(16).padStart(2, "0")).join(" ")} …`;
      output.append(preview);
    } else if (result.status === "message" && result.type === TYPE_IMAGE) {
      const { width, height, pixels } = result.image;
      show(foundBadge(result), "ok", "16 levels per color, from the top 4 bits of each value.", true);
      const canvas = document.createElement("canvas");
      canvas.className = "hidden-image";
      drawPixels(canvas, pixels, width, height);
      output.prepend(canvas);
    } else if (result.status === "message") {
      show(foundBadge(result), "ok", result.text);
      lastText = result.text;
      $("extract-copy").disabled = false;
      if (result.decoy !== undefined) addNote(`Without the password, Eve reads only the decoy: “${result.decoy}”`);
      if (password && !result.encrypted) addNote("The message was not encrypted, so it needed no password.");
    } else if (result.status === "needs_password") {
      show("Locked", "error", "The message is encrypted. Enter the password to read it.", true);
    } else if (result.status === "wrong_password") {
      show("Wrong password", "error", "The password does not match, so the message cannot be decrypted.", true);
    } else {
      show("Nothing found", "error", password
        ? "No hidden message in this image, neither in plain order nor scattered with this password."
        : "No hidden message in this image.", true);
    }
    if (result.status === "needs_password" || result.status === "wrong_password") showHeader({ ...result, encrypted: true });
    if (result.status === "message") showHeader(result);
    button.disabled = false;
  }

  onImageDrop(zone, (file) => setImage(file, file.name));
  $("extract-from-hide").addEventListener("click", () => setImage(app.stego.blob, "stego.png from Hide"));
  app.events.addEventListener("stego", () => { $("extract-from-hide").disabled = false; });
  button.addEventListener("click", run);
  $("extract-copy").addEventListener("click", () => navigator.clipboard?.writeText(lastText));
}
