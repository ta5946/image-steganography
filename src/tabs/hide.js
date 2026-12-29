/**
 * Hide tab: Alice chooses a cover image, writes a message or picks random filler,
 * adds an optional password and hides it, then compares the cover with the stego image.
 */

import { loadImage, savePng, drawPixels, formatBytes } from "../image_io.js";
import {
  hide, capacityBytes, randomFiller, textToBytes, opaqueSlots, CapacityError,
  HEADER_BYTES, TYPE_TEXT, TYPE_RANDOM,
} from "../stego.js";
import { OVERHEAD_BYTES } from "../crypto.js";
import { mse, psnr } from "../analysis.js";
import { onImageDrop, formatNumber, formatPsnr } from "./common.js";

/** Sets up the Hide tab. */
export function initHide(app, samples) {
  const $ = (id) => document.getElementById(id);
  const message = $("hide-message");
  const password = $("hide-password");
  const button = $("hide-button");
  const status = $("hide-status");
  const fillButtons = [...document.querySelectorAll("[data-fill]")];

  let cover = null;
  let capacity = 0;
  let filler = 0;
  let downloadUrl = null;

  for (const sample of samples) {
    $("hide-sample").add(new Option(sample.label, sample.file));
  }

  /** Loads a new cover image, shrinking it once if it is very large. */
  async function setCover(blob, name) {
    try {
      const image = await loadImage(blob, { resize: true });
      const opaque = opaqueSlots(image.pixels).length / 3;
      cover = { ...image, name };
      capacity = capacityBytes(image.pixels);
      drawPixels($("hide-original"), image.pixels, image.width, image.height);
      $("hide-stego").getContext("2d").clearRect(0, 0, 1e4, 1e4);
      const parts = [`${name}, ${formatNumber(image.width)} × ${formatNumber(image.height)} px`];
      if (image.resized) {
        parts.push(`resized from ${formatNumber(image.original.width)} × ${formatNumber(image.original.height)}`);
      }
      const skipped = image.width * image.height - opaque;
      if (skipped > 0) parts.push(`${formatNumber(skipped)} transparent pixels skipped`);
      $("hide-image-info").textContent = parts.join(", ");
      resetResult();
      update();
    } catch {
      cover = null;
      $("hide-image-info").textContent = "This file could not be read as an image.";
      update();
    }
  }

  /** Clears the metrics and the download after the inputs change. */
  function resetResult() {
    $("hide-mse").textContent = "–";
    $("hide-psnr").textContent = "–";
    $("hide-download").disabled = true;
    status.textContent = "";
  }

  /** Bytes the current payload needs, header and encryption included. */
  function neededBytes() {
    const body = filler ? Math.floor(capacity * filler) - HEADER_BYTES - (password.value ? OVERHEAD_BYTES : 0)
      : textToBytes(message.value).length;
    return HEADER_BYTES + Math.max(1, body) + (password.value ? OVERHEAD_BYTES : 0);
  }

  /** Updates the capacity line, the active step and the Hide button. */
  function update() {
    const scatter = $("hide-randomized");
    scatter.disabled = !password.value;
    if (!password.value) scatter.checked = false;
    const hasPayload = filler > 0 || message.value.length > 0;
    const capacityLine = $("hide-capacity");
    capacityLine.classList.remove("error");
    if (!cover) {
      capacityLine.textContent = "Choose an image first.";
    } else if (!hasPayload) {
      capacityLine.textContent = `The image holds ${formatBytes(capacity)}.`;
    } else {
      const needed = neededBytes();
      const share = (100 * needed) / capacity;
      if (needed > capacity) {
        capacityLine.textContent = `Too long: needs ${formatBytes(needed)}, the image holds ${formatBytes(capacity)}.`;
        capacityLine.classList.add("error");
      } else {
        capacityLine.textContent = `Uses ${share < 1 ? share.toFixed(2) : share.toFixed(0)}% of the capacity, ${formatBytes(needed)} of ${formatBytes(capacity)}.`;
      }
    }
    button.disabled = !cover || !hasPayload || neededBytes() > capacity;
    const active = !cover ? "step-image" : !hasPayload ? "step-message" : "step-hide";
    for (const step of document.querySelectorAll(".step")) step.classList.toggle("active", step.id === active);
  }

  /** Chooses a share of random filler, or switches it off when clicked again. */
  function setFiller(share) {
    filler = filler === share ? 0 : share;
    for (const fill of fillButtons) fill.setAttribute("aria-pressed", String(Number(fill.dataset.fill) === filler));
    message.disabled = filler > 0;
    message.placeholder = filler ? `Random data, ${filler * 100}% of the capacity` : "The cake is a lie.";
    resetResult();
    update();
  }

  /** Reads the options of the optional features, if the page shows them. */
  function options() {
    const checked = (id) => $(id)?.checked ?? false;
    return { randomized: checked("hide-randomized"), matching: checked("hide-matching") };
  }

  /** Hides the payload and shows the result. */
  async function run() {
    button.disabled = true;
    status.className = "status";
    status.textContent = "Hiding…";
    try {
      const { randomized, matching } = options();
      const encrypted = password.value !== "";
      const payload = filler ? randomFiller(cover.pixels, filler, { encrypted }) : textToBytes(message.value);
      const result = await hide(cover.pixels, payload, {
        type: filler ? TYPE_RANDOM : TYPE_TEXT, password: password.value, randomized, matching,
      });
      const blob = await savePng(result.pixels, cover.width, cover.height);
      const error = mse(cover.pixels, result.pixels);
      drawPixels($("hide-stego"), result.pixels, cover.width, cover.height);
      $("hide-mse").textContent = error.toFixed(error < 0.01 ? 4 : 2);
      $("hide-psnr").textContent = formatPsnr(psnr(error));
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      downloadUrl = URL.createObjectURL(blob);
      $("hide-download").disabled = false;
      status.className = "status ok";
      const notes = [encrypted && "encrypted", randomized && "scattered", matching && "with LSB matching"].filter(Boolean);
      status.textContent = `Hidden ${formatBytes(result.bytesWritten)}${notes.length ? `, ${notes.join(", ")}` : ""}.`;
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

  onImageDrop($("hide-drop"), (file) => {
    $("hide-sample").value = "";
    setCover(file, file.name);
  });
  $("hide-sample").addEventListener("change", async (event) => {
    const file = event.target.value;
    if (!file) return;
    const response = await fetch(`assets/images/${file}`);
    setCover(await response.blob(), file);
  });
  for (const fill of fillButtons) fill.addEventListener("click", () => setFiller(Number(fill.dataset.fill)));
  message.addEventListener("input", () => { resetResult(); update(); });
  password.addEventListener("input", () => { resetResult(); update(); });
  $("hide-options").addEventListener("change", () => { resetResult(); update(); });
  button.addEventListener("click", run);
  $("hide-download").addEventListener("click", () => {
    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = "stego.png";
    link.click();
  });
  update();
}
