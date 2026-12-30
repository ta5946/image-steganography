/**
 * Hide tab: Alice chooses a cover image and what to hide (a text, random data or an image),
 * adds an optional password and hides it, then compares the cover with the stego image.
 */

import { loadImage, savePng, drawPixels, formatBytes } from "../image_io.js";
import {
  hide, hideWithDecoy, hideImage, decoyCapacity, imageCapacity, capacityBytes, randomFiller,
  textToBytes, opaqueSlots, CapacityError, HEADER_BYTES, TYPE_TEXT, TYPE_RANDOM,
} from "../stego.js";
import { OVERHEAD_BYTES } from "../crypto.js";
import { mse, psnr, ssim } from "../analysis.js";
import { onImageDrop, formatNumber, formatPsnr } from "./common.js";

/** Sets up the Hide tab. */
export function initHide(app, samples) {
  const $ = (id) => document.getElementById(id);
  const message = $("hide-message");
  const decoy = $("hide-decoy");
  const useDecoy = $("hide-use-decoy");
  const password = $("hide-password");
  const orderButtons = [...document.querySelectorAll("[data-order]")];
  const changeButtons = [...document.querySelectorAll("[data-change]")];
  const scatterButton = document.querySelector("[data-order='scattered']");
  const matchingButton = document.querySelector("[data-change='matching']");
  const button = $("hide-button");
  const status = $("hide-status");
  const fillButtons = [...document.querySelectorAll("[data-fill]")];
  const modeButtons = [...document.querySelectorAll("[data-mode]")];

  let cover = null;
  let capacity = 0;
  let mode = "text";
  let filler = 0;
  let scattered = false;
  let matching = false;
  let secret = null;
  let downloadUrl = null;

  for (const sample of samples) {
    $("hide-sample").add(new Option(sample.label, sample.file));
    $("hide-secret-sample").add(new Option(sample.label, sample.file));
  }

  /** Loads a new cover image, shrinking it once if it is very large. */
  async function setCover(blob, name) {
    try {
      const image = await loadImage(blob, { resize: true });
      const opaque = opaqueSlots(image.pixels).length / 3;
      cover = { ...image, name };
      capacity = capacityBytes(image.pixels);
      drawPixels($("hide-original"), image.pixels, image.width, image.height);
      $("hide-stego").width = 0;
      const parts = [`${name}, ${formatNumber(image.width)} × ${formatNumber(image.height)} px`];
      if (image.resized) {
        parts.push(`resized from ${formatNumber(image.original.width)} × ${formatNumber(image.original.height)}`);
      }
      const skipped = image.width * image.height - opaque;
      if (skipped > 0) parts.push(`${formatNumber(skipped)} transparent pixels skipped`);
      $("hide-image-info").textContent = parts.join(", ");
      if (secret) await setSecret(secret.blob, secret.name);
    } catch {
      cover = null;
      $("hide-image-info").textContent = "This file could not be read as an image.";
    }
    resetResult();
    update();
  }

  /** Loads the image to hide, shrunk so it fits into the cover with image in image. */
  async function setSecret(blob, name) {
    try {
      const maxPixels = cover ? imageCapacity(cover.pixels) : Infinity;
      const image = await loadImage(blob, { resize: true, maxPixels });
      secret = { ...image, blob, name };
      drawPixels($("hide-secret-preview"), image.pixels, image.width, image.height);
      $("hide-secret-preview").hidden = false;
      $("hide-secret-info").textContent = `${name}, ${formatNumber(image.width)} × ${formatNumber(image.height)} px`
        + (image.width !== image.original.width ? ", shrunk to fit the cover" : "");
    } catch {
      secret = null;
      $("hide-secret-info").textContent = "This file could not be read as an image.";
    }
    resetResult();
    update();
  }

  /** Clears the metrics and the download after the inputs change. */
  function resetResult() {
    for (const id of ["hide-mse", "hide-psnr", "hide-ssim"]) $(id).textContent = "–";
    $("hide-download").disabled = true;
    status.textContent = "";
  }

  /** Whether the real message hides behind a decoy, which needs both texts and a password. */
  function decoyMode() {
    return mode === "text" && useDecoy.checked;
  }

  /** Checks whether the current payload can be hidden and returns a problem, or an empty string. */
  function problem() {
    if (!cover) return "Choose an image first.";
    if (mode === "random" && !filler) return "Choose how much random data to hide.";
    if (mode === "image" && !secret) return "Choose an image to hide.";
    if (mode === "text" && !message.value) return `The image holds ${formatBytes(capacity)}.`;
    if (decoyMode()) {
      if (!password.value) return "A decoy needs a password for the real message.";
      if (!decoy.value) return "Write the decoy message too.";
      const room = decoyCapacity(cover.pixels);
      if (HEADER_BYTES + textToBytes(message.value).length + OVERHEAD_BYTES > room) {
        return `Too long: the real message can use ${formatBytes(room)}.`;
      }
      if (HEADER_BYTES + textToBytes(decoy.value).length > capacity) return "The decoy does not fit.";
    }
    if (mode === "text" && !decoyMode() && neededBytes() > capacity) {
      return `Too long: needs ${formatBytes(neededBytes())}, the image holds ${formatBytes(capacity)}.`;
    }
    return "";
  }

  /** Bytes a text or random payload needs, header and encryption included. */
  function neededBytes() {
    if (mode === "random") return Math.floor(capacity * filler);
    return HEADER_BYTES + textToBytes(message.value).length + (password.value ? OVERHEAD_BYTES : 0);
  }

  /** Describes how much of the cover a payload without problems uses. */
  function usage() {
    if (decoyMode()) {
      return `The real message goes into the second lowest bits, which hold ${formatBytes(decoyCapacity(cover.pixels))}.`;
    }
    if (mode === "image") {
      const share = (100 * secret.width * secret.height) / (cover.width * cover.height);
      return `Uses the lowest 4 bits of ${share.toFixed(0)}% of the pixels.`;
    }
    const share = (100 * neededBytes()) / capacity;
    return `Uses ${share < 1 ? share.toFixed(2) : share.toFixed(0)}% of the capacity, ${formatBytes(neededBytes())} of ${formatBytes(capacity)}.`;
  }

  /** Updates the capacity line, the options, the active step and the Hide button. */
  function update() {
    const issue = problem();
    const waiting = !cover || (mode === "text" && !message.value) || (mode === "random" && !filler) || (mode === "image" && !secret);
    const line = $("hide-capacity");
    line.textContent = issue || usage();
    line.classList.toggle("error", Boolean(issue) && !waiting);
    button.disabled = Boolean(issue);

    const imageMode = mode === "image";
    password.disabled = imageMode;
    scatterButton.disabled = !password.value || decoyMode() || imageMode;
    if (scatterButton.disabled) scattered = false;
    matchingButton.disabled = decoyMode() || imageMode;
    if (matchingButton.disabled) matching = false;
    for (const button of orderButtons) button.setAttribute("aria-pressed", String((button.dataset.order === "scattered") === scattered));
    for (const button of changeButtons) button.setAttribute("aria-pressed", String((button.dataset.change === "matching") === matching));
    $("hide-password-note").textContent = imageMode ? "Image in image works without a password."
      : decoyMode() ? "Encrypts the real message with AES first."
        : "Encrypts the message with AES first, and lets you scatter it.";

    const active = !cover ? "step-image" : waiting ? "step-message" : "step-hide";
    for (const step of document.querySelectorAll(".step")) step.classList.toggle("active", step.id === active);
  }

  /** Switches between hiding a text, random data or an image. */
  function setMode(next) {
    mode = next;
    for (const modeButton of modeButtons) modeButton.setAttribute("aria-pressed", String(modeButton.dataset.mode === mode));
    for (const panel of document.querySelectorAll(".mode")) panel.hidden = panel.dataset.for !== mode;
    button.textContent = { text: "Hide message", random: "Hide random data", image: "Hide image" }[mode];
    resetResult();
    update();
  }

  /** Chooses a share of random filler. */
  function setFiller(share) {
    filler = share;
    for (const fill of fillButtons) fill.setAttribute("aria-pressed", String(Number(fill.dataset.fill) === filler));
    resetResult();
    update();
  }

  /** Hides the payload of the current mode. */
  async function hidePayload() {
    if (mode === "image") return hideImage(cover.pixels, secret.pixels, secret.width, secret.height);
    if (decoyMode()) {
      return hideWithDecoy(cover.pixels, textToBytes(message.value), textToBytes(decoy.value), { password: password.value });
    }
    const encrypted = password.value !== "";
    const payload = mode === "random" ? randomFiller(cover.pixels, filler, { encrypted }) : textToBytes(message.value);
    return hide(cover.pixels, payload, {
      type: mode === "random" ? TYPE_RANDOM : TYPE_TEXT,
      password: password.value, randomized: scattered, matching,
    });
  }

  /** Hides the payload and shows the result. */
  async function run() {
    button.disabled = true;
    status.className = "status";
    status.textContent = "Hiding…";
    try {
      const result = await hidePayload();
      const blob = await savePng(result.pixels, cover.width, cover.height);
      const error = mse(cover.pixels, result.pixels);
      drawPixels($("hide-stego"), result.pixels, cover.width, cover.height);
      $("hide-mse").textContent = error.toFixed(error < 0.01 ? 4 : 2);
      $("hide-psnr").textContent = formatPsnr(psnr(error));
      $("hide-ssim").textContent = ssim(cover.pixels, result.pixels, cover.width, cover.height).toFixed(4);
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = URL.createObjectURL(blob);
      $("hide-download").disabled = false;
      const notes = [
        password.value && mode !== "image" && "encrypted", scattered && "scattered", matching && "with LSB matching",
        decoyMode() && "behind a decoy", mode === "image" && "as an image",
      ].filter(Boolean);
      status.className = "status ok";
      status.textContent = `Hidden ${formatBytes(result.bytesWritten)}${notes.length ? `, ${notes.join(", ")}` : ""}.`;
      if (matchMedia("(max-width: 760px)").matches) $("hide-stego").scrollIntoView({ behavior: "smooth", block: "center" });
      app.publishStego({
        blob, width: cover.width, height: cover.height,
        pixels: result.pixels, coverPixels: cover.pixels, sizeText: formatBytes(blob.size),
      });
    } catch (error) {
      status.className = "status error";
      status.textContent = error instanceof CapacityError ? "The message does not fit into this image." : error.message;
    } finally {
      update();
    }
  }

  /** Loads a bundled demo image as a blob. */
  async function fetchSample(file) {
    const response = await fetch(`assets/images/${file}`);
    return response.blob();
  }

  onImageDrop($("hide-drop"), (file) => {
    $("hide-sample").value = "";
    setCover(file, file.name);
  });
  $("hide-sample").addEventListener("change", async (event) => {
    if (event.target.value) setCover(await fetchSample(event.target.value), event.target.value);
  });
  $("hide-secret-sample").addEventListener("change", async (event) => {
    if (event.target.value) setSecret(await fetchSample(event.target.value), event.target.value);
  });
  $("hide-secret-file").addEventListener("change", (event) => {
    const file = event.target.files[0];
    event.target.value = "";
    if (file) {
      $("hide-secret-sample").value = "";
      setSecret(file, file.name);
    }
  });
  for (const modeButton of modeButtons) modeButton.addEventListener("click", () => setMode(modeButton.dataset.mode));
  for (const fill of fillButtons) fill.addEventListener("click", () => setFiller(Number(fill.dataset.fill)));
  for (const input of [message, decoy, password]) input.addEventListener("input", () => { resetResult(); update(); });
  useDecoy.addEventListener("change", () => {
    decoy.hidden = !useDecoy.checked;
    message.placeholder = useDecoy.checked ? "The real, secret message" : "The cake is a lie.";
    resetResult();
    update();
  });
  for (const button of orderButtons) {
    button.addEventListener("click", () => { scattered = button.dataset.order === "scattered"; resetResult(); update(); });
  }
  for (const button of changeButtons) {
    button.addEventListener("click", () => { matching = button.dataset.change === "matching"; resetResult(); update(); });
  }
  button.addEventListener("click", run);
  $("hide-download").addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "stego.png";
    link.click();
  });
  update();
}
